from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ChatIntent = Literal[
    "status_question",
    "policy_question",
    "document_question",
    "eta_question",
    "complaint",
    "compensation",
    "cancellation",
    "legal",
    "smalltalk",
    "out_of_scope",
    "unsafe",
]

EscalationReason = Literal[
    "complaint",
    "compensation",
    "cancellation",
    "legal",
    "unsafe",
    "low_confidence",
    "no_source",
]

Severity = Literal["none", "low", "medium", "high"]


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


class Citation(CamelModel):
    policyId: str
    policyVersion: int
    chunkId: str
    title: str
    page: int | None = None
    section: str | None = None
    snippet: str

    @field_validator("snippet")
    @classmethod
    def clamp_snippet(cls, v: str) -> str:
        return v[:200]


class HealthResponse(CamelModel):
    status: str = "ok"
    vectorStore: str
    llm: str


class JobQueuedResponse(CamelModel):
    jobId: str
    status: Literal["queued"] = "queued"


class JobStatusResponse(CamelModel):
    jobId: str
    type: Literal["ingest", "workflow_generate"]
    status: Literal["queued", "running", "succeeded", "failed"]
    progress: int = Field(ge=0, le=100)
    result: dict[str, Any] | None = None
    error: dict[str, Any] | None = None


class DeletePolicyResponse(CamelModel):
    deleted: bool = True
    removedChunks: int


class PolicyScopeItem(CamelModel):
    policyId: str
    policyVersion: int


class SearchRequest(CamelModel):
    query: str = Field(min_length=1)
    policyScope: list[PolicyScopeItem] = Field(default_factory=list)
    topK: int = Field(default=5, ge=1, le=20)


class SearchResultItem(CamelModel):
    chunkId: str
    score: float
    text: str
    page: int | None = None
    section: str | None = None
    title: str


class SearchResponse(CamelModel):
    results: list[SearchResultItem]


class WorkflowOptions(CamelModel):
    maxStages: int = Field(default=8, ge=4, le=12)


class WorkflowGenerateRequest(CamelModel):
    policyId: str
    policyVersion: int
    category: str = "onboarding"
    options: WorkflowOptions = Field(default_factory=WorkflowOptions)


class RequiredDocument(CamelModel):
    key: str
    label: str
    description: str


class CommonBlocker(CamelModel):
    code: str
    label: str
    customerMessage: str
    typicalResolutionHours: float | None = None


class WorkflowStage(CamelModel):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    order: int = Field(ge=1)
    name: str
    customerDescription: str
    ownerType: Literal["customer", "provider", "system"]
    slaHours: float | None = None
    isTerminal: bool
    requiredDocuments: list[RequiredDocument] = Field(default_factory=list)
    commonBlockers: list[CommonBlocker] = Field(default_factory=list)
    customerNextAction: str | None = None
    exitCriteria: str
    sourceRefs: list[Citation] = Field(default_factory=list)


class GeneratedWorkflow(CamelModel):
    name: str
    category: str = "onboarding"
    stages: list[WorkflowStage] = Field(min_length=2)

    @model_validator(mode="after")
    def validate_stages(self) -> "GeneratedWorkflow":
        orders = [s.order for s in self.stages]
        if orders != list(range(1, len(self.stages) + 1)):
            raise ValueError("Stage orders must be contiguous starting at 1")
        keys = [s.key for s in self.stages]
        if len(keys) != len(set(keys)):
            raise ValueError("Stage keys must be unique")
        terminals = [i for i, s in enumerate(self.stages) if s.isTerminal]
        if terminals != [len(self.stages) - 1]:
            raise ValueError("Exactly one stage must have isTerminal=true and it must be the last stage")
        return self


class WorkflowGenerateResult(CamelModel):
    policyId: str
    policyVersion: int
    workflow: GeneratedWorkflow
    warnings: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


class ExplainRequest(CamelModel):
    customerFirstName: str
    policyScope: list[PolicyScopeItem] = Field(default_factory=list)
    application: dict[str, Any]
    stage: dict[str, Any]
    nextStage: dict[str, Any] | None = None
    health: dict[str, Any]
    blocker: dict[str, Any] | None = None
    eta: dict[str, Any]
    openActions: list[dict[str, Any]] = Field(default_factory=list)
    recentEvents: list[dict[str, Any]] = Field(default_factory=list)


class ExplainResponse(CamelModel):
    summary: str
    whyStuckExplanation: str | None = None
    customerNextStep: str | None = None
    isActionRequiredFromCustomer: bool
    citations: list[Citation] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)


class ChatHistoryItem(CamelModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(CamelModel):
    question: str = Field(min_length=1, max_length=500)
    customerFirstName: str
    policyScope: list[PolicyScopeItem] = Field(default_factory=list)
    caseContext: dict[str, Any]
    history: list[ChatHistoryItem] = Field(default_factory=list)


class ChatResponse(CamelModel):
    answer: str
    citations: list[Citation] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
    intent: ChatIntent
    escalate: bool
    escalationReason: EscalationReason | None = None
    suggestedFollowUps: list[str] = Field(default_factory=list)


class SummaryRequest(CamelModel):
    scope: Literal["portfolio", "application"]
    policyScope: list[PolicyScopeItem] = Field(default_factory=list)
    cases: list[dict[str, Any]] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def validate_scope(self) -> "SummaryRequest":
        if self.scope == "application" and len(self.cases) != 1:
            raise ValueError("application scope requires exactly 1 case")
        return self


class SummaryIssue(CamelModel):
    applicationId: str
    applicationNumber: str
    severity: Severity
    issue: str
    rootCause: str
    ownerOfDelay: Literal["customer", "provider"] | None = None
    recommendedAction: str
    citations: list[Citation] = Field(default_factory=list)


class CustomerDraft(CamelModel):
    applicationId: str
    message: str


class SummaryResponse(CamelModel):
    headline: str
    overview: str
    patterns: list[str] = Field(default_factory=list)
    issues: list[SummaryIssue] = Field(default_factory=list)
    customerDrafts: list[CustomerDraft] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
