import asyncio
import logging
import time
from typing import Any
import uuid
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, UploadFile
from fastapi.exceptions import RequestValidationError

from app.chains import run_chat, run_explain, run_summary, run_workflow_generate
from app.config import Settings, get_settings
from app.errors import (
    ServiceError,
    service_error_handler,
    unhandled_error_handler,
    validation_error_handler,
)
from app.ingestion import chunk_sections, parse_document, validate_file
from app.jobs import JobStore, send_callback
from app.llm import build_chat_model
from app.schemas import (
    ChatRequest,
    ChatResponse,
    DeletePolicyResponse,
    ExplainRequest,
    ExplainResponse,
    HealthResponse,
    JobQueuedResponse,
    JobStatusResponse,
    SearchRequest,
    SearchResponse,
    SummaryRequest,
    SummaryResponse,
    WorkflowGenerateRequest,
)
from app.vector_store import PolicyVectorStore

logger = logging.getLogger("rag_service")
logging.basicConfig(level=logging.INFO)


def create_app(
    settings: Settings | None = None,
    store: PolicyVectorStore | None = None,
    job_store: JobStore | None = None,
    llm_override: Any = None,
) -> FastAPI:
    cfg = settings or get_settings()
    vec_store = store or PolicyVectorStore(settings=cfg)
    jobs = job_store or JobStore(cfg.JOBS_DB_PATH)
    llm_client = llm_override if llm_override is not None else build_chat_model(cfg)

    app = FastAPI(title="Policy-Driven Onboarding RAG Service", version="1.0.0")
    app.add_exception_handler(ServiceError, service_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(Exception, unhandled_error_handler)

    def require_service_key(x_service_key: str | None = Header(default=None, alias="X-Service-Key")) -> None:
        if not cfg.SERVICE_API_KEY or not x_service_key or x_service_key != cfg.SERVICE_API_KEY:
            raise ServiceError(401, "UNAUTHORIZED", "Missing or invalid X-Service-Key")

    @app.get("/health", response_model=HealthResponse)
    @app.get("/v1/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        llm_status = "configured" if (llm_client is not None or cfg.GROQ_API_KEY) else "unconfigured"
        return HealthResponse(status="ok", vectorStore=vec_store.health_check(), llm=llm_status)

    async def _ingest_task(
        job_id: str,
        content: bytes,
        ext: str,
        policy_id: str,
        policy_version: int,
        title: str,
        category: str,
    ) -> None:
        jobs.update(job_id, "running", 20)
        try:
            sections, page_count = await asyncio.to_thread(parse_document, content, ext)
            jobs.update(job_id, "running", 50)
            docs = await asyncio.to_thread(chunk_sections, sections, policy_id, policy_version, title, category)
            chunk_count = await asyncio.to_thread(vec_store.upsert_policy_chunks, policy_id, policy_version, docs)
            result = {"chunkCount": chunk_count, "pageCount": page_count, "warnings": []}
            jobs.update(job_id, "succeeded", 100, result=result)
            await send_callback(job_id, "ingest", policy_id, policy_version, "succeeded", result=result)
        except ServiceError as exc:
            err = {"code": exc.code, "message": exc.message}
            jobs.update(job_id, "failed", 100, error=err)
            await send_callback(job_id, "ingest", policy_id, policy_version, "failed", error=err)
        except Exception as exc:
            err = {"code": "INTERNAL_ERROR", "message": str(exc)}
            jobs.update(job_id, "failed", 100, error=err)
            await send_callback(job_id, "ingest", policy_id, policy_version, "failed", error=err)

    async def _workflow_task(job_id: str, req: WorkflowGenerateRequest) -> None:
        jobs.update(job_id, "running", 25)
        try:
            res = await asyncio.to_thread(run_workflow_generate, req, vec_store, llm_client)
            result = res.model_dump()
            jobs.update(job_id, "succeeded", 100, result=result)
            await send_callback(job_id, "workflow_generate", req.policyId, req.policyVersion, "succeeded", result=result)
        except ServiceError as exc:
            err = {"code": exc.code, "message": exc.message}
            jobs.update(job_id, "failed", 100, error=err)
            await send_callback(job_id, "workflow_generate", req.policyId, req.policyVersion, "failed", error=err)
        except Exception as exc:
            err = {"code": "INTERNAL_ERROR", "message": str(exc)}
            jobs.update(job_id, "failed", 100, error=err)
            await send_callback(job_id, "workflow_generate", req.policyId, req.policyVersion, "failed", error=err)

    @app.post("/v1/policies/ingest", status_code=202, response_model=JobQueuedResponse, dependencies=[Depends(require_service_key)])
    async def ingest_policy(
        background_tasks: BackgroundTasks,
        file: UploadFile = File(...),
        policyId: str = Form(...),
        policyVersion: int = Form(...),
        title: str = Form(...),
        category: str = Form(...),
    ) -> JobQueuedResponse:
        content = await file.read()
        ext = validate_file(file.filename or "", len(content), cfg.MAX_UPLOAD_MB)
        job_id = jobs.create("ingest")
        background_tasks.add_task(_ingest_task, job_id, content, ext, policyId, policyVersion, title, category)
        return JobQueuedResponse(jobId=job_id, status="queued")

    @app.get("/v1/jobs/{jobId}", response_model=JobStatusResponse, dependencies=[Depends(require_service_key)])
    async def get_job(jobId: str) -> JobStatusResponse:
        job = jobs.get(jobId)
        if not job:
            raise ServiceError(404, "POLICY_NOT_FOUND", f"Job {jobId} not found")
        return JobStatusResponse.model_validate(job)

    @app.delete("/v1/policies/{policyId}", response_model=DeletePolicyResponse, dependencies=[Depends(require_service_key)])
    async def delete_policy(policyId: str) -> DeletePolicyResponse:
        removed = vec_store.delete_policy(policyId)
        return DeletePolicyResponse(deleted=True, removedChunks=removed)

    @app.post("/v1/policies/search", response_model=SearchResponse, dependencies=[Depends(require_service_key)])
    async def search_policies(req: SearchRequest) -> SearchResponse:
        scope = [s.model_dump() for s in req.policyScope]
        results = vec_store.search(query=req.query, policy_scope=scope, top_k=req.topK)
        return SearchResponse.model_validate({"results": results})

    @app.post("/v1/workflows/generate", status_code=202, response_model=JobQueuedResponse, dependencies=[Depends(require_service_key)])
    async def generate_workflow(req: WorkflowGenerateRequest, background_tasks: BackgroundTasks) -> JobQueuedResponse:
        # Ensure policy vectors exist before queueing
        vec_store.get_policy_chunks(req.policyId, req.policyVersion)
        job_id = jobs.create("workflow_generate")
        background_tasks.add_task(_workflow_task, job_id, req)
        return JobQueuedResponse(jobId=job_id, status="queued")

    @app.post("/v1/applications/explain", response_model=ExplainResponse, dependencies=[Depends(require_service_key)])
    async def explain_application(req: ExplainRequest) -> ExplainResponse:
        t0 = time.perf_counter()
        res = await asyncio.to_thread(run_explain, req, vec_store, llm_client, cfg)
        logger.info(
            "requestId=%s endpoint=/v1/applications/explain latencyMs=%.1f chunkIds=%s confidence=%.3f",
            uuid.uuid4().hex[:10],
            (time.perf_counter() - t0) * 1000,
            [c.chunkId for c in res.citations],
            res.confidence,
        )
        return res

    @app.post("/v1/chat/ask", response_model=ChatResponse, dependencies=[Depends(require_service_key)])
    async def ask_chat(req: ChatRequest) -> ChatResponse:
        t0 = time.perf_counter()
        res = await asyncio.to_thread(run_chat, req, vec_store, llm_client, cfg)
        logger.info(
            "requestId=%s endpoint=/v1/chat/ask latencyMs=%.1f chunkIds=%s confidence=%.3f",
            uuid.uuid4().hex[:10],
            (time.perf_counter() - t0) * 1000,
            [c.chunkId for c in res.citations],
            res.confidence,
        )
        return res

    @app.post("/v1/summaries/generate", response_model=SummaryResponse, dependencies=[Depends(require_service_key)])
    async def generate_summary(req: SummaryRequest) -> SummaryResponse:
        t0 = time.perf_counter()
        res = await asyncio.to_thread(run_summary, req, vec_store, llm_client, cfg)
        logger.info(
            "requestId=%s endpoint=/v1/summaries/generate latencyMs=%.1f confidence=%.3f",
            uuid.uuid4().hex[:10],
            (time.perf_counter() - t0) * 1000,
            res.confidence,
        )
        return res

    return app


app = create_app()
