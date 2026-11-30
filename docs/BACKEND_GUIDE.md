# Backend Guide (`/server`)

Concise implementation reference for Node 20 + Express + Mongoose + Zod + `node-cron`. Full field & payload schemas: [PROJECT_SPEC.md](./PROJECT_SPEC.md) (Sections 4, 5, 6, 7, 10).

## 1. MongoDB Collections (Mongoose `timestamps: true`)

- `users`: `name`, `email` (unique lowercase), `passwordHash` (bcrypt ≥10, never returned), `role` (`customer|manager|admin`), `isActive`, `phone`, `lastLoginAt`.
- `policies`: `title`, `description`, `category` (`onboarding|billing|installation|faq|other`), `version`, `file` (`/server/storage/policies`), `status` (`uploaded|ingesting|ingested|generating_workflow|workflow_ready|failed`), `ragJobId`, `chunkCount`, `pageCount`, `error`, `workflowId`, `uploadedBy`.
- `workflows`: `name`, `category`, `policyId`, `policyVersion`, `version`, `status` (`draft|published|archived`), `stages[]` (`key`, `order`, `name`, `customerDescription`, `ownerType`, `slaHours`, `isTerminal`, `requiredDocuments[]`, `commonBlockers[]`, `customerNextAction`, `exitCriteria`, `sourceRefs[]`), `generationMeta`, `publishedAt`, `publishedBy`. *Only one `published` workflow per category; existing apps keep their `workflowId`.*
- `applications`: `applicationNumber` (`APP-YYYY-NNNNNN`), `customerId`, `workflowId`, `applicantDetails`, `status` (`active|on_hold|completed|cancelled`), `currentStageKey`, `stageEnteredAt`, `blocker`, `health`, `eta`, `explanation`, `lastActivityAt`, `completedAt`.
- `applicationEvents` (append-only): `applicationId`, `type`, `stageKey`, `title`, `description`, `internalNote` (never sent to customers), `payload`, `actorType`, `actorId`, `visibleToCustomer`.
- `actionRequests`: `applicationId`, `stageKey`, `type`, `title`, `description`, `documentKey`, `status` (`open|submitted|completed|overdue|cancelled`), `dueAt` (`now + 72h`), `createdBy`, `completedAt`. *Auto-created per `requiredDocuments` on stage entry.*
- `documents`: `applicationId`, `actionRequestId`, `documentKey`, `originalName`, `mimeType`, `size`, `storagePath`, `status` (`uploaded|accepted|rejected`), `rejectionReason`, `uploadedBy`, `reviewedBy`, `reviewedAt`.
- `summaries`: `scope` (`application|portfolio`), `applicationId`, `filters`, `generatedBy`, `stats` (backend-computed), `content` (from RAG), `confidence`, `source`.
- `chatMessages`: `applicationId`, `customerId`, `role`, `content`, `citations[]`, `confidence`, `intent`, `escalated`, `escalationReason`.
- `notifications`: `userId`, `applicationId`, `type`, `title`, `body`, `readAt`.
- `customerMessages`: `applicationId`, `sentBy`, `body`, `source` (`manual|ai_draft`).
- `auditLogs`: `actorId`, `actorRole`, `action`, `targetType`, `targetId`, `metadata`, `ip`.

## 2. Deterministic Business Rules

1. **Lifecycle:** Submit uses published `onboarding` workflow (`409 NO_PUBLISHED_WORKFLOW` if absent) → starts at `order: 1`, writes events, creates auto actions, computes health+ETA, calls RAG explain async. Transition (`POST /manager/applications/:id/transition`) advances `order + 1` (or any stage with `force: true` for admin), clears blocker, cancels old open actions, creates new auto actions, sets `completed` on terminal stage.
2. **Stuck Engine** (runs on case events + every 15 min):
   - `SLA_EXCEEDED`: `slaHours != null && elapsedHours > slaHours`
   - `CUSTOMER_ACTION_OVERDUE`: open customer action with `dueAt < now`
   - `BLOCKER_ACTIVE`: `blocker != null`
   - `BLOCKER_EXCEEDED_TYPICAL`: `blocker.typicalResolutionHours != null && hoursSince(blocker.since) > typicalResolutionHours`
   - `NO_ACTIVITY`: `hoursSince(lastActivityAt) > IDLE_DAYS * 24` (`IDLE_DAYS=3`)
   - Severity: `high` (`ratio > 2` or `BLOCKER_EXCEEDED_TYPICAL` or customer action overdue `> 48h`), `medium` (`ratio > 1.25` or `BLOCKER_ACTIVE`), `low` (otherwise), `none` (not stuck).
   - `ownerOfDelay`: `'customer'` if `CUSTOMER_ACTION_OVERDUE`, else `'provider'` if stuck, else `null`.
   - Flips trigger `stuck_detected` (+ notification) or `stuck_resolved`.
3. **ETA Engine** (never AI): `manager_override` (`blocker.estimatedResolutionAt`) → `blocker` (`blocker.since + typicalResolutionHours`) → `sla` (`stageEnteredAt + slaHours` when not stuck) → `unknown` (`null`). `activation = stageCompletion + sum(later slaHours)` (`null` if any is `null`).
4. **Publish Validation:** ≥ 2 stages, contiguous `order` from 1, unique `key`, last stage is sole `isTerminal`, every non-terminal stage has `slaHours > 0`, every stage has `name` + `customerDescription`. Otherwise `409 WORKFLOW_INCOMPLETE`.
5. **Security & RBAC:**
   - Customer routes filter by `customerId = req.user.id` and return `404` (never `403`) on unowned apps *before* any RAG call.
   - Strip `internalNote` and `visibleToCustomer=false` events for customers.
   - Zod-validate all inputs (reject unknown fields). Helmet, CORS (`CLIENT_URL`), Multer allow-list + random filenames outside web root (10 MB policy, 5 MB customer docs), rate limits (`auth` 10/min/IP, `chat` 20/min/user, `general` 200/min/IP).

## 3. Background Jobs (`node-cron`)

- `stuckEvaluator` (15m): recompute health + ETA, notify on changes.
- `overdueActions` (15m): set `open` actions past `dueAt` to `overdue`.
- `explanationRefresh` (1h): refresh explanations older than 24h on active cases.
- `policyJobReconciler` (1m): poll `GET /v1/jobs/{jobId}` for `ingesting` / `generating_workflow` policies.

## 4. API Route Groups (`/api/v1`)

- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`.
- **Public:** `GET /config/public`, `GET /health`.
- **Admin (`admin`):** `/admin/policies` (POST, GET, GET `:id`, POST `:id/generate-workflow`, DELETE `:id`, GET `:id/file`), `/admin/workflows` (GET, GET `:id`, PATCH `:id`, POST `:id/publish`, POST `:id/archive`), `/admin/users` (GET, POST, PATCH `:id`), `GET /admin/audit-logs`.
- **Customer (`customer`):** `POST/GET /customer/applications`, `GET /customer/applications/:id`, `GET .../tracking`, `GET .../events`, `GET .../actions`, `POST/GET .../documents`, `POST/GET .../chat`, `GET /customer/notifications`, `PATCH /customer/notifications/:id/read`.
- **Manager (`manager|admin`):** `GET /manager/dashboard/stats`, `GET /manager/applications`, `GET /manager/applications/:id`, `POST .../transition`, `PUT/DELETE .../blocker`, `PATCH .../eta`, `POST .../action-requests`, `PATCH /manager/documents/:id`, `POST .../messages`, `POST .../notes`, `POST/GET /manager/summaries`, `POST /manager/applications/:id/summary`.
