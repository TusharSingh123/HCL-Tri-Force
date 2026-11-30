# Policy-Driven Application Tracking Platform

> **Team:** `HCL-Tri-Force`  
> **Members:**
> - **Tushar Singh** — System Spec & Docs (`/docs`), Python RAG Microservice (`/rag-service`)
> - **Sahil (`sahil-arsss`)** — Node/Express Backend, Deterministic Engines, MongoDB & Contracts (`/server`, `/contracts`)
> - **Anwar Ali** — React + TypeScript Frontend UI (`/client`)

---

## 1. Problem Statement

When individual customers apply for broadband/telecom onboarding, they wait in silence across identity review, approval, and service setup without visibility into:
- Which stage their application is currently in and how long it normally takes.
- Whether the case is **stuck**, why it is delayed, and who owns the delay (customer vs. provider).
- What concrete action (such as uploading a missing document) is required to move forward.

At the same time, operations managers spend manual effort scanning queues for overdue cases and writing repetitive status updates, while workflows drift out of sync with company policy documents.

---

## 2. Solution Summary

A full-stack **Policy-Driven Application Tracking Platform** built around the core principle **"AI explains, rules decide"**:

1. **Policy → Workflow Extraction (Admin + RAG):** Admins upload company policy files (`PDF`, `DOCX`, `TXT`, `MD`). The FastAPI RAG service parses, chunks, and extracts a structured onboarding workflow (stages, SLAs, required documents, common blockers, and policy citations) as a `draft` for human review and publishing.
2. **Deterministic Tracking & Rules Engine (Node Backend):** Every status decision — stuck detection (`SLA_EXCEEDED`, `CUSTOMER_ACTION_OVERDUE`, `BLOCKER_ACTIVE`, `BLOCKER_EXCEEDED_TYPICAL`, `NO_ACTIVITY`), severity (`none|low|medium|high`), delay ownership (`customer|provider`), ETA calculation, stage transitions, and RBAC — is computed deterministically in `/server`.
3. **Transparent Customer Tracking & Grounded Q&A:** Customers view a live stage timeline, plain-language status banner, next-step upload actions, and an AI chat assistant that cites retrieved policy chunks and automatically escalates complaints, compensation, cancellations, legal, unsafe prompts, or unsupported topics.
4. **One-Click Manager Summaries (Human-in-the-Loop):** Managers filter stuck queues, review documents, set/clear blockers, and generate one-click portfolio or single-case AI summaries with backend-computed stats and editable customer message drafts (never sent automatically).

---

## 3. Technology Stack

| Layer | Directory | Stack |
| :--- | :--- | :--- |
| **Frontend** | `/client` | React 19, TypeScript, Vite 6, React Router v7, TanStack Query, Axios, Tailwind CSS v4, Lucide Icons, Vitest + Testing Library |
| **Backend API** | `/server` | Node.js 20+, Express 4, Mongoose 8 (MongoDB), Zod, JWT, `bcryptjs`, Multer, Helmet, CORS, `express-rate-limit`, `node-cron`, `node --test` |
| **RAG Microservice** | `/rag-service` | Python 3.11+, FastAPI, Pydantic v2, LangChain, Qdrant (`qdrant-client`), Groq (`langchain-groq`, `openai/gpt-oss-120b`), `sentence-transformers` (`all-MiniLM-L6-v2`), PyMuPDF, `python-docx`, SQLite (`jobs.db`), `pytest` |
| **Contracts & Docs** | `/contracts`, `/docs` | Shared RAG fixtures, sample onboarding PDF, canonical spec & service guides |

---

## 4. Architecture & Documentation

```text
React Client (:5173) ──HTTPS/JWT──▶ Node/Express API (:5000, /api/v1) ──▶ MongoDB (:27017)
                                           │            ▲
                                    X-Service-Key   /internal/rag/callback
                                           ▼            │
                                    FastAPI RAG (:8000, /v1) ──▶ Qdrant / Local Tracker Chunks + Groq LLM
```

- [docs/PROJECT_SPEC.md](./docs/PROJECT_SPEC.md) — Canonical specification, schemas, business rules, and error codes
- [docs/ARCHITECTURE_AND_CONTRACTS.md](./docs/ARCHITECTURE_AND_CONTRACTS.md) — Cross-service contracts, envelopes, and fallbacks
- [docs/BACKEND_GUIDE.md](./docs/BACKEND_GUIDE.md) — Backend models, deterministic engines, RBAC, and cron jobs
- [docs/FRONTEND_GUIDE.md](./docs/FRONTEND_GUIDE.md) — Frontend routes and UI requirements
- [docs/RAG_SERVICE_GUIDE.md](./docs/RAG_SERVICE_GUIDE.md) — RAG endpoints, chunking, and guardrails
- [docs/SETUP_AND_TESTING.md](./docs/SETUP_AND_TESTING.md) — Environment variables, seed data, and verification checklist

---

## 5. Setup & Run Instructions

### Prerequisites
- **Node.js** `20+` and **npm** or **pnpm**
- **Python** `3.11+`
- **MongoDB** running locally at `mongodb://localhost:27017/apptrack` (or update `MONGO_URI` in `server/.env`)

### 5.1 Configure Environment Files
Copy each `.env.example` to `.env` (real `.env` files are excluded by `.gitignore` and never committed):

```powershell
copy server\.env.example server\.env
copy rag-service\.env.example rag-service\.env
copy client\.env.example client\.env
```

- In `rag-service/.env`, set `GROQ_API_KEY=<your-groq-key>` (and optionally `QDRANT_URL` / `QDRANT_API_KEY`, or set `USE_LOCAL_TRACKERS=true` for zero-latency local tracker retrieval + in-memory ingestion).
- In `server/.env`, set `RAG_MODE=live` to call `rag-service` on port `8000` (or `RAG_MODE=mock` to run backend-only using `/contracts/fixtures/rag-*.json`). Ensure `SERVICE_API_KEY` matches across `server/.env` and `rag-service/.env`.
- In `client/.env`, `VITE_API_BASE_URL=http://localhost:5000/api/v1` and `VITE_USE_MOCK=false` connect the UI to the live backend.

### 5.2 Install Dependencies & Seed Demo Data

```powershell
# 1. Backend (/server)
cd server
npm install            # or: pnpm install
npm run seed           # seeds 4 synthetic demo users, 1 published workflow, 10 applications

# 2. RAG Service (/rag-service)
cd ..\rag-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

# 3. Frontend (/client)
cd ..\client
pnpm install           # or: npm install
```

### 5.3 Start All Services

Run each service in a separate terminal:

```powershell
# Terminal 1 — RAG Microservice (:8000)
cd rag-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Node Backend (:5000)
cd server
npm run dev

# Terminal 3 — React Frontend (:5173)
cd client
pnpm dev               # or: npm run dev
```

Open **http://localhost:5173** and sign in with any synthetic seeded account (password: `Password123!`):
- **Admin:** `admin@demo.com`
- **Manager:** `manager@demo.com`
- **Customers:** `customer1@demo.com`, `customer2@demo.com`

---

## 6. Running Automated Tests

All three services include automated tests covering core flows and non-happy-path error/security cases (RBAC `403`, invalid `X-Service-Key` `401`, strict Zod unknown-field rejection, incomplete workflow publish `409`, prompt injection escalation, hallucinated ID filtering, and `404` envelopes):

```powershell
# Backend tests (16 tests — Node built-in test runner)
cd server
npm test

# RAG service tests (8 tests — pytest)
cd ..\rag-service
.\.venv\Scripts\python.exe -m pytest -v

# Frontend tests & production typecheck/build (6 tests — Vitest + Vite)
cd ..\client
pnpm test && pnpm build   # or: npm test && npm run build
```

---

## 7. Implemented vs. Simulated / Mocked

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Auth, RBAC & Ownership Isolation** | Implemented | JWT access/refresh tokens, bcrypt password hashing, strict Zod validation, `404` on unowned customer applications before any RAG call. |
| **Deterministic Stuck, ETA & Publish Engines** | Implemented | Full SLA, overdue action, blocker, idle-activity, ETA priority (`manager_override` → `blocker` → `sla` → `unknown`), and publish validation rules. |
| **MongoDB Persistence & File Uploads** | Implemented | 12 Mongoose collections + Multer disk uploads (`server/storage/`) + `node-cron` background evaluators and job reconciler. |
| **Policy Ingestion, Workflow Gen, Explain, Chat, Summary** | Implemented | FastAPI + LangChain + Groq (`openai/gpt-oss-120b`) + Qdrant vector store + callback/polling job tracking + citation & date-grounding guardrails. |
| **Provider Operations (ID Checks / Line Setup)** | Simulated | Intentionally simulated via manual manager/admin stage transitions, blockers, and document accept/reject actions (no external telco APIs). |
| **Demo Data & Seed Script** | Synthetic | All users, policy fixtures, and 10 applications in `npm run seed` are synthetic; no real personal data exists in the repository. |
| **Offline / Fallback Modes** | Built-in Mock/Fallback | `RAG_MODE=mock` (`/server`), `USE_LOCAL_TRACKERS=true` (`/rag-service` in-memory tracker store), and `VITE_USE_MOCK=true` (`/client`) allow isolated testing when upstream services are offline. |

---

## 8. Assumptions

- **Calendar Hours for SLAs:** Stage `slaHours` are evaluated in calendar hours; policies mentioning business days emit a warning for admin review before publishing.
- **No Auto-Advance:** Accepting a customer document completes the `ActionRequest` and updates case health/ETA, but managers explicitly move applications between stages.
- **One Published Workflow per Category:** Publishing a new `onboarding` workflow archives the previous published one; existing applications remain pinned to the `workflowId` active at submission.
- **In-App Notifications & Polling:** Notifications are stored in MongoDB and surfaced in-app (no email/SMS gateway); UI refreshes via polling rather than WebSockets/SSE.
- **Static Support Contact:** Support contact details in escalation cards are configured via environment variables (`GET /api/v1/config/public`).

---

## 9. Known Limitations

- **No OCR for Scanned PDFs:** Policy PDFs must contain selectable text (≥ 200 characters); scanned image-only PDFs fail ingestion with `422 PARSE_FAILED`.
- **In-Memory Local Tracker Mode (`USE_LOCAL_TRACKERS=true`):** Speeds up retrieval and preloads `rag-service/data/broadband_onboarding_tracker.md`, but newly uploaded policy chunks stay in `rag-service` RAM and clear on restart (set `USE_LOCAL_TRACKERS=false` to persist vectors in Qdrant; remote Qdrant Cloud queries add latency).
- **In-Memory Refresh Token Revocation:** Logged-out refresh tokens are tracked in an in-memory `Set` inside `server/src/routes/auth.js` and reset on server restart (intended to move to DB/Redis for multi-instance production).
- **LLM Rate Limits:** Under Groq free-tier limits, rapid consecutive workflow-generation and summary requests may hit `429` retries (~10 s delay).
- **Customer Documents Are Not AI-Parsed:** Uploaded customer files (`PDF`/`JPG`/`PNG`) are stored for human manager review and are never sent to `/rag-service` or the LLM.
