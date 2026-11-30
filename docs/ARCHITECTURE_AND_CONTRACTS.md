# Architecture & Cross-Service Contracts

Concise reference for cross-service conventions and Backend ↔ RAG integration. Canonical contract: [PROJECT_SPEC.md](./PROJECT_SPEC.md).

## 1. Service Topology & Ownership

| Service | Stack | Port / Prefix | Owns | Directory |
| :--- | :--- | :--- | :--- | :--- |
| `client` | React 18, Vite, React Router, TanStack Query, Axios, Tailwind | `5173` | UI only (no business rules) | `/client` |
| `server` | Node 20, Express, Mongoose, Zod, JWT, Multer, `node-cron` | `5000` (`/api/v1`) | Auth, RBAC, DB, deterministic rules, file storage, RAG client | `/server` |
| `rag-service` | Python 3.11+, FastAPI, Pydantic v2, LangChain, Qdrant, `sentence-transformers`, PyMuPDF, `python-docx` | `8000` (`/v1`) | Policy ingestion, vector store, LLM calls (no MongoDB access) | `/rag-service` |
| `MongoDB` | MongoDB 7 | `27017` | Persistent store for all app collections | — |

## 2. Global API Conventions

- **Naming & IDs:** `camelCase` JSON in both Node and Python (via Pydantic aliases). Mongo `_id` maps to `id` (24-char hex string).
- **Dates & Durations:** ISO 8601 UTC strings (`2026-12-01T09:30:00.000Z`). Durations are numbers in hours (`slaHours`, `elapsedHours`).
- **Headers:**
  - Client → Backend: `Authorization: Bearer <accessToken>`
  - Backend ↔ RAG: `X-Service-Key: <SERVICE_API_KEY>` (RAG service must never be exposed publicly)
- **Envelopes:**
  - Success: `{ "success": true, "data": <payload>, "meta": { ... } }` (`meta` optional)
  - Error: `{ "success": false, "error": { "code": "STRING_CODE", "message": "Human readable", "details": {} } }`
- **Pagination & Sorting:** `?page=1&limit=20` (max `100`), `meta: { page, limit, total, totalPages }`; `?sort=createdAt:desc`.

## 3. Shared Enums & Citation Shape

- **Roles:** `customer`, `manager`, `admin`
- **Event types:** `application_submitted`, `stage_entered`, `stage_completed`, `blocker_added`, `blocker_cleared`, `action_requested`, `document_uploaded`, `document_accepted`, `document_rejected`, `action_completed`, `message_sent`, `stuck_detected`, `stuck_resolved`, `application_completed`, `application_cancelled`, `note_added`
- **Severity:** `none`, `low`, `medium`, `high`
- **Stuck reason codes:** `SLA_EXCEEDED`, `CUSTOMER_ACTION_OVERDUE`, `BLOCKER_ACTIVE`, `BLOCKER_EXCEEDED_TYPICAL`, `NO_ACTIVITY`
- **Stage tracking status:** `completed`, `current`, `upcoming`
- **Citation:** `{ policyId, policyVersion, chunkId, title, page, section, snippet }` (`snippet` ≤ 200 chars; `page`, `section` nullable)

## 4. Standard Backend Error Codes

`400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND` (also returned for other customers' apps), `409 NO_PUBLISHED_WORKFLOW`, `409 INVALID_TRANSITION`, `409 POLICY_NOT_READY`, `409 WORKFLOW_INCOMPLETE` (`details.problems[]`), `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `429 RATE_LIMITED`, `502 RAG_UNAVAILABLE`, `500 INTERNAL_ERROR`.

## 5. Backend ↔ RAG Integration

- **Single client:** Only `server/src/services/ragClient.js` calls `/v1/*`.
- **Timeouts & Retries:** `ingest`/`generate`: 15 s (202 accept); `explain`: 20 s (1 retry on network/5xx); `chat`: 30 s (1 retry on network/5xx); `summary`: 90 s. Never retry 4xx.
- **Mock mode:** `RAG_MODE=mock` returns fixtures from `/contracts/fixtures/rag-*.json`.
- **Privacy minimization:** Never send passwords, tokens, other customers' data, or document file contents. Send `customerFirstName` only (never email/phone/address).
- **Schema validation & Fallbacks:** Validate every RAG response with Zod.
  - `ingest`/`generate` down → `policy.status = "failed"`, `error.code = "RAG_UNAVAILABLE"`.
  - `explain` down → deterministic template fallback (`source: "fallback"`).
  - `chat` down → `{ escalated: true, escalationReason: "assistant_unavailable", content: "I can't answer that right now. Please contact support." }`.
  - `summary` down → `502 RAG_UNAVAILABLE` (UI still displays backend stats + stuck queue).
- **Async callback:** RAG calls `POST {BACKEND_URL}/internal/rag/callback` (`X-Service-Key`) with `{ jobId, type: "ingest"|"workflow_generate", policyId, policyVersion, status, result, error }`. Backend reconciler polls `GET /v1/jobs/{jobId}` every 1 min as fallback.
