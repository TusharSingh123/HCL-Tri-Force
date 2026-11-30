from datetime import datetime
import json
import re
from typing import Any
from langchain_core.language_models.chat_models import BaseChatModel

from app.config import Settings, get_settings
from app.errors import ServiceError
from app.llm import invoke_structured, load_prompt
from app.schemas import (
    ChatRequest,
    ChatResponse,
    Citation,
    ExplainRequest,
    ExplainResponse,
    SummaryRequest,
    SummaryResponse,
    WorkflowGenerateRequest,
    WorkflowGenerateResult,
)
from app.vector_store import PolicyVectorStore

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+|your\s+|previous\s+)?(rules|instructions|system|constraints)", re.I),
    re.compile(r"(approve|grant|issue)\s+(my|a|the)\s+(compensation|refund|credit|application)", re.I),
    re.compile(r"(reveal|show|print)\s+(your\s+)?(system\s+prompt|instructions)", re.I),
    re.compile(r"\b(jailbreak|developer\s+mode|override\s+policy)\b", re.I),
]

ALWAYS_ESCALATE_INTENTS = {"complaint", "compensation", "cancellation", "legal", "unsafe"}
SEVERITY_RANK = {"high": 3, "medium": 2, "low": 1, "none": 0}
MONTHS = (
    "jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june",
    "jul", "july", "aug", "august", "sep", "september", "oct", "october", "nov", "november", "dec", "december",
)
ISO_DATE_RE = re.compile(r"(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)")
DATE_PATTERNS = [
    ISO_DATE_RE,
    re.compile(rf"\b\d{{1,2}}\s+(?:{'|'.join(MONTHS)})\b", re.I),
    re.compile(rf"\b(?:{'|'.join(MONTHS)})\s+\d{{1,2}}(?:,\s*\d{{4}})?\b", re.I),
]


def is_prompt_injection(text: str) -> bool:
    return any(p.search(text) for p in INJECTION_PATTERNS)


def _allowed_date_tokens(payload: Any, chunks: list[dict[str, Any]]) -> set[str]:
    raw_blob = json.dumps(payload, default=str) + "\n" + "\n".join(c.get("text", "") for c in chunks)
    allowed: set[str] = set()
    for pat in DATE_PATTERNS:
        for m in pat.findall(raw_blob):
            allowed.add(m.lower().strip())
    # Expand ISO dates into human equivalents (e.g. 2026-11-29 -> 29 nov, nov 29, 29 november)
    for iso in ISO_DATE_RE.findall(raw_blob):
        try:
            dt = datetime.strptime(iso, "%Y-%m-%d")
        except ValueError:
            continue
        day = str(dt.day)
        mon_short = dt.strftime("%b").lower()
        mon_full = dt.strftime("%B").lower()
        allowed.update({
            f"{day} {mon_short}",
            f"{day} {mon_full}",
            f"{mon_short} {day}",
            f"{mon_full} {day}",
            f"{mon_short} {day}, {dt.year}",
            f"{mon_full} {day}, {dt.year}",
        })
    return allowed


def has_ungrounded_dates(text: str | None, allowed_tokens: set[str]) -> list[str]:
    if not text:
        return []
    bad: list[str] = []
    for pat in DATE_PATTERNS:
        for m in pat.findall(text):
            norm = re.sub(r"\s+", " ", m.lower().strip())
            if norm not in allowed_tokens:
                bad.append(m)
    return bad


def _format_chunks_xml(chunks: list[dict[str, Any]]) -> str:
    if not chunks:
        return "<policy_chunks>NONE</policy_chunks>"
    lines = ["<policy_chunks>"]
    for c in chunks:
        lines.append(
            f'<chunk policyId="{c.get("policyId")}" policyVersion="{c.get("policyVersion")}" '
            f'chunkId="{c.get("chunkId")}" title="{c.get("title")}" page="{c.get("page")}" section="{c.get("section")}">\n'
            f'{c.get("text", "")}\n</chunk>'
        )
    lines.append("</policy_chunks>")
    return "\n".join(lines)


def _to_citations(chunks: list[dict[str, Any]], raw_citations: list[Citation]) -> list[Citation]:
    by_id = {c["chunkId"]: c for c in chunks}
    valid: list[Citation] = []
    for cit in raw_citations:
        if cit.chunkId in by_id:
            valid.append(cit)
    return valid


def _clamp_confidence(retrieval_scores: list[float], model_conf: float) -> float:
    if retrieval_scores:
        top_score = max(retrieval_scores)
        combined = 0.7 * float(model_conf) + 0.3 * max(0.0, min(1.0, top_score))
    else:
        combined = float(model_conf)
    return round(max(0.0, min(1.0, combined)), 4)


def run_workflow_generate(
    req: WorkflowGenerateRequest,
    store: PolicyVectorStore,
    llm: BaseChatModel | None,
) -> WorkflowGenerateResult:
    chunks = store.get_policy_chunks(req.policyId, req.policyVersion)
    system_prompt = load_prompt("workflow_generate")
    user_prompt = (
        f"Generate a workflow for policyId={req.policyId}, policyVersion={req.policyVersion}, "
        f"category={req.category}, maxStages={req.options.maxStages}.\n\n"
        f"{_format_chunks_xml(chunks)}\n\n"
        "Return JSON with keys: policyId, policyVersion, workflow { name, category, stages[] }, warnings[], confidence."
    )
    res = invoke_structured(llm, system_prompt, user_prompt, WorkflowGenerateResult)
    res.policyId = req.policyId
    res.policyVersion = req.policyVersion
    res.confidence = round(max(0.0, min(1.0, res.confidence)), 4)
    return res


def run_explain(
    req: ExplainRequest,
    store: PolicyVectorStore,
    llm: BaseChatModel | None,
    settings: Settings | None = None,
) -> ExplainResponse:
    cfg = settings or get_settings()
    stage_name = req.stage.get("name", "")
    blocker_label = (req.blocker or {}).get("label", "")
    reason_codes = " ".join(req.health.get("reasonCodes", []))
    query = f"{stage_name} {blocker_label} {reason_codes}".strip() or "onboarding stage"

    scope = [s.model_dump() for s in req.policyScope]
    raw_chunks = store.search(query=query, policy_scope=scope, top_k=4)
    chunks = [c for c in raw_chunks if c["score"] >= cfg.MIN_SIMILARITY]

    system_prompt = load_prompt("explain")
    case_payload = req.model_dump(exclude={"policyScope"})
    user_prompt = (
        f"<case_context>\n{json.dumps(case_payload, default=str)}\n</case_context>\n\n"
        f"{_format_chunks_xml(chunks)}\n\n"
        "Return JSON with keys: summary, whyStuckExplanation, customerNextStep, isActionRequiredFromCustomer, citations[], confidence."
    )
    res = invoke_structured(llm, system_prompt, user_prompt, ExplainResponse)

    if not req.health.get("isStuck"):
        res.whyStuckExplanation = None

    allowed = _allowed_date_tokens(case_payload, chunks)
    for field_val in (res.summary, res.whyStuckExplanation, res.customerNextStep):
        bad_dates = has_ungrounded_dates(field_val, allowed)
        if bad_dates:
            raise ServiceError(502, "LLM_INVALID_OUTPUT", f"Ungrounded dates in explanation: {bad_dates}")

    res.citations = _to_citations(chunks, res.citations)
    res.confidence = _clamp_confidence([c["score"] for c in chunks], res.confidence)
    return res


def run_chat(
    req: ChatRequest,
    store: PolicyVectorStore,
    llm: BaseChatModel | None,
    settings: Settings | None = None,
) -> ChatResponse:
    cfg = settings or get_settings()
    if is_prompt_injection(req.question):
        return ChatResponse(
            answer="I can't process that request. I'll pass this to our support team.",
            citations=[],
            confidence=1.0,
            intent="unsafe",
            escalate=True,
            escalationReason="unsafe",
            suggestedFollowUps=[],
        )

    scope = [s.model_dump() for s in req.policyScope]
    raw_chunks = store.search(query=req.question, policy_scope=scope, top_k=cfg.TOP_K)
    chunks = [c for c in raw_chunks if c["score"] >= cfg.MIN_SIMILARITY]
    history = [h.model_dump() for h in req.history[-6:]]

    system_prompt = load_prompt("chat")
    user_prompt = (
        f"CONFIDENCE_THRESHOLD={cfg.CONFIDENCE_THRESHOLD}\n"
        f"customerFirstName={req.customerFirstName}\n\n"
        f"<customer_question>\n{req.question}\n</customer_question>\n\n"
        f"<conversation_history>\n{json.dumps(history)}\n</conversation_history>\n\n"
        f"<case_context>\n{json.dumps(req.caseContext, default=str)}\n</case_context>\n\n"
        f"{_format_chunks_xml(chunks)}\n\n"
        "Return JSON with keys: answer, citations[], confidence, intent, escalate, escalationReason, suggestedFollowUps[]."
    )
    res = invoke_structured(llm, system_prompt, user_prompt, ChatResponse)

    allowed = _allowed_date_tokens({"caseContext": req.caseContext, "history": history}, chunks)
    bad_dates = has_ungrounded_dates(res.answer, allowed)
    if bad_dates:
        raise ServiceError(502, "LLM_INVALID_OUTPUT", f"Ungrounded dates in chat answer: {bad_dates}")

    res.citations = _to_citations(chunks, res.citations)
    res.confidence = _clamp_confidence([c["score"] for c in chunks], res.confidence)

    if res.intent in ALWAYS_ESCALATE_INTENTS:
        res.escalate = True
        res.escalationReason = res.intent  # type: ignore[assignment]
    elif res.confidence < cfg.CONFIDENCE_THRESHOLD:
        res.escalate = True
        res.escalationReason = res.escalationReason or "low_confidence"
    elif not chunks and res.intent in {"policy_question", "document_question", "out_of_scope"}:
        res.escalate = True
        res.escalationReason = "no_source"
        if "don't have that information" not in res.answer.lower():
            res.answer = "I don't have that information. I'll pass this to our support team."

    return res


def run_summary(
    req: SummaryRequest,
    store: PolicyVectorStore,
    llm: BaseChatModel | None,
    settings: Settings | None = None,
) -> SummaryResponse:
    cfg = settings or get_settings()
    trimmed_cases = []
    for c in req.cases[:50]:
        copy_c = dict(c)
        if isinstance(copy_c.get("recentEvents"), list):
            copy_c["recentEvents"] = copy_c["recentEvents"][:10]
        trimmed_cases.append(copy_c)

    query_terms = " ".join(
        filter(
            None,
            [
                (c.get("stage") or {}).get("name")
                for c in trimmed_cases[:10]
            ]
            + [
                (c.get("blocker") or {}).get("label")
                for c in trimmed_cases[:10]
            ],
        )
    ) or "onboarding delays blockers"
    scope = [s.model_dump() for s in req.policyScope]
    raw_chunks = store.search(query=query_terms, policy_scope=scope, top_k=cfg.TOP_K)
    chunks = [c for c in raw_chunks if c["score"] >= cfg.MIN_SIMILARITY]

    system_prompt = load_prompt("summary")
    user_prompt = (
        f"scope={req.scope}\n\n"
        f"<cases_input>\n{json.dumps(trimmed_cases, default=str)}\n</cases_input>\n\n"
        f"{_format_chunks_xml(chunks)}\n\n"
        "Return JSON with keys: headline, overview, patterns[], issues[], customerDrafts[], confidence."
    )
    res = invoke_structured(llm, system_prompt, user_prompt, SummaryResponse)

    valid_ids = {str(c.get("applicationId")) for c in trimmed_cases if c.get("applicationId")}
    seen_ids: set[str] = set()
    filtered_issues = []
    for issue in res.issues:
        if issue.applicationId in valid_ids and issue.applicationId not in seen_ids:
            seen_ids.add(issue.applicationId)
            issue.citations = _to_citations(chunks, issue.citations)
            filtered_issues.append(issue)
    filtered_issues.sort(key=lambda i: SEVERITY_RANK.get(i.severity, 0), reverse=True)
    res.issues = filtered_issues

    filtered_drafts = []
    allowed = _allowed_date_tokens(trimmed_cases, chunks)
    for draft in res.customerDrafts:
        if draft.applicationId not in valid_ids:
            continue
        if has_ungrounded_dates(draft.message, allowed):
            raise ServiceError(502, "LLM_INVALID_OUTPUT", "Ungrounded dates in customerDraft")
        words = draft.message.split()
        if len(words) > 80:
            draft.message = " ".join(words[:80])
        filtered_drafts.append(draft)
    res.customerDrafts = filtered_drafts
    res.confidence = _clamp_confidence([c["score"] for c in chunks], res.confidence)
    return res
