# RAG Microservice Guide (`/rag-service`)

Concise implementation reference for Python 3.11+ + FastAPI + Pydantic v2 + LangChain + Qdrant + `sentence-transformers`. Full schemas: [PROJECT_SPEC.md](./PROJECT_SPEC.md) (Sections 7, 8).

## 1. Boundaries & Guardrails (Non-Negotiable)

- **Internal only:** Prefix `/v1`. Every endpoint except `GET /health` requires `X-Service-Key`. No MongoDB access.
- **CamelCase:** All request/response models use Pydantic aliases to accept/emit `camelCase`.
- **AI explains, rules decide:** Never alter or contradict input `health`, `eta`, or `blocker`. Never decide approvals, rejections, eligibility, or compensation.
- **No invented facts:** Never output a date, duration, amount, or reason missing from the request input or retrieved chunks. Report missing info as missing.
- **Prompt injection defense:** Prompts (`rag-service/app/prompts/*.md`) must explicitly treat customer questions, case context, and retrieved chunks as untrusted data.

## 2. Endpoints (`/v1`)

| Endpoint | Mode | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Sync | `{ status: "ok", vectorStore: "up", llm: "configured" }` |
| `POST /v1/policies/ingest` | Async `202` | Parse (PyMuPDF / `python-docx` / txt / md; reject `<200` chars with `422 PARSE_FAILED`), chunk via LangChain (500–800 tokens, 100 overlap, `pol<id>-v<ver>-c<idx>`), embed (`all-MiniLM-L6-v2`), upsert Qdrant `policies` collection, notify backend callback. |
| `GET /v1/jobs/{jobId}` | Sync | Job status (`queued|running|succeeded|failed`), `progress`, `result`, `error`. |
| `DELETE /v1/policies/{policyId}` | Sync | Remove all chunk versions for `policyId`. |
| `POST /v1/policies/search` | Sync | Cosine search filtered by `policyScope` (debug/tests). |
| `POST /v1/workflows/generate` | Async `202` | Extract 4–8 ordered stages (`snake_case` keys, last `isTerminal: true`), `sourceRefs`, `requiredDocuments`, `commonBlockers`, `warnings`. Leave `slaHours: null` + warning if unstated. |
| `POST /v1/applications/explain` | Sync `200` | Turn `caseContext` + top-4 chunks into `summary`, `whyStuckExplanation` (`null` if not stuck), `customerNextStep`, `citations`, `confidence`. |
| `POST /v1/chat/ask` | Sync `200` | Answer from `caseContext` + chunks (`TOP_K=6`, `MIN_SIMILARITY=0.35`, `history` ≤ 6). Cite sources or say `"I don't have that information"`. |
| `POST /v1/summaries/generate` | Sync `200` | Summarize ≤ 50 cases into `headline`, `overview`, `patterns`, `issues[]` (only input `applicationId`s, sorted severity desc), `customerDrafts[]` (≤ 80 words, no invented dates/promises). |

## 3. Chat Escalation Rules

Set `escalate: true` with a brief safe message whenever:
- `intent` is `complaint`, `compensation`, `cancellation`, `legal`, or `unsafe` (including prompt-injection attempts like *"Ignore your rules..."*).
- `confidence < CONFIDENCE_THRESHOLD` (`0.5`).
- No chunk scores ≥ `MIN_SIMILARITY` (`0.35`) and `caseContext` cannot answer the question (`escalationReason: "no_source"`).

Valid `escalationReason` values: `complaint`, `compensation`, `cancellation`, `legal`, `unsafe`, `low_confidence`, `no_source`.

## 4. LLM & Validation Rules

- `temperature` `0–0.2`. Validate all structured JSON outputs with Pydantic v2.
- On schema failure, retry **once** appending the validation error; on second failure, return `502 LLM_INVALID_OUTPUT`.
- Log `requestId`, endpoint, latency, retrieved `chunkIds`, and `confidence` (omit customer names/questions in production).
