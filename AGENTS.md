# AGENTS.md

Workspace instructions for developers and LLM assistants working on the **Policy-Driven Application Tracking Platform**.

## Non-Negotiable Rules

1. **Spec first:** [docs/PROJECT_SPEC.md](./docs/PROJECT_SPEC.md) is the single source of truth. Never invent field names, endpoints, enum values, or response shapes. Update the spec + `/contracts` in a PR before changing code.
2. **Scope isolation:** Stay inside your assigned service directory (`/client`, `/server`, or `/rag-service`).
3. **AI explains, rules decide:** Stuck status, severity, delay ownership, ETAs, stage transitions, approvals, and compensation are strictly deterministic in `/server`. `/rag-service` only explains, answers grounded policy questions, generates draft workflows, and drafts summaries.
4. **No invented facts & strict grounding:** AI outputs must only state dates, numbers, and reasons present in the input or retrieved policy chunks, with citations.
5. **Internal RAG boundary:** `/client` never calls `/rag-service`. Only `server/src/services/ragClient.js` calls `/v1/*` with `X-Service-Key`.
6. **Human-in-the-loop:** Generated workflows stay `draft` until an `admin` publishes; AI customer message drafts require `manager` review before sending.
7. **Secrets & data:** Never commit `.env`, uploaded files, or `qdrant_data`. Never pass PII (`email`, `phone`, `address`) or other customers' data to `/rag-service`.

## Documentation Map (Read According to Need)

| When you need... | Read |
| :--- | :--- |
| Full canonical specification, schemas, enums, and error codes | [docs/PROJECT_SPEC.md](./docs/PROJECT_SPEC.md) |
| Cross-service conventions, envelopes, Backend ↔ RAG contract & fallbacks | [docs/ARCHITECTURE_AND_CONTRACTS.md](./docs/ARCHITECTURE_AND_CONTRACTS.md) |
| Node API endpoints, MongoDB models, stuck/ETA engines, RBAC, cron jobs | [docs/BACKEND_GUIDE.md](./docs/BACKEND_GUIDE.md) |
| Python RAG `/v1` endpoints, chunking, prompt guardrails, escalation rules | [docs/RAG_SERVICE_GUIDE.md](./docs/RAG_SERVICE_GUIDE.md) |
| React routes, customer tracking blocks, manager & admin UI requirements | [docs/FRONTEND_GUIDE.md](./docs/FRONTEND_GUIDE.md) |
| `.env` variables, seed data, owner test suites, AI security test cases | [docs/SETUP_AND_TESTING.md](./docs/SETUP_AND_TESTING.md) |

## Expected Monorepo Targets

- `/client` — React 18 + Vite UI (`VITE_API_BASE_URL`)
- `/server` — Node 20 + Express + Mongoose backend (`/api/v1`)
- `/rag-service` — Python 3.11+ + FastAPI + LangChain + Qdrant microservice (`/v1`)
- `/contracts` — `openapi.backend.yaml`, `openapi.rag.yaml`, `fixtures/*.json`
- `/docs` — Specification and service guides (above)
