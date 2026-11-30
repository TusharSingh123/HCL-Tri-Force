# Frontend Guide (`/client`)

Concise implementation reference for React 18 + Vite + React Router + TanStack Query + Axios + Tailwind. Full API shapes: [PROJECT_SPEC.md](./PROJECT_SPEC.md) (Sections 6, 9).

## 1. Core Principle

UI only—**no business rules in the browser**. Never compute `isStuck`, `severity`, `ownerOfDelay`, or ETAs in React; render what `/api/v1` returns and never call `/v1/*` (RAG service) directly.

## 2. Routes & Roles

| Route | Role | Purpose & Key Calls |
| :--- | :--- | :--- |
| `/login`, `/register` | Public | `POST /auth/login`, `POST /auth/register` |
| `/dashboard` | `customer` | Own applications list + notifications bell (`GET /customer/applications`, `GET /customer/notifications`) |
| `/applications/new` | `customer` | Submit onboarding application (`POST /customer/applications`; handle `409 NO_PUBLISHED_WORKFLOW` empty state) |
| `/applications/:id` | `customer` | Tracking dashboard (`GET .../tracking` polled every 30 s, `.../events`, `.../documents`, `.../chat`) |
| `/manager` | `manager` \| `admin` | Stats + filterable/sortable case queue (`GET /manager/dashboard/stats`, `GET /manager/applications`) |
| `/manager/applications/:id` | `manager` \| `admin` | Case detail, transition, blockers, actions, doc review, internal notes, messages, single-case summary |
| `/manager/summaries` | `manager` \| `admin` | One-click portfolio summary + `"Use draft"` (`POST/GET /manager/summaries`) |
| `/admin/policies` | `admin` | Upload/list/delete policies (`POST/GET /admin/policies`) |
| `/admin/policies/:id` | `admin` | Poll status every 3 s while `ingesting`/`generating_workflow`; link to generated workflow |
| `/admin/workflows/:id` | `admin` | Edit draft stages, inspect `generationMeta.warnings` & `sourceRefs`, publish (`PATCH`/`POST .../publish`) |
| `/admin/users` | `admin` | List/create/toggle users (`GET/POST/PATCH /admin/users`) |

## 3. Required Customer Tracking Blocks (`/applications/:id`)

All blocks read from `data.tracking` (`GET /customer/applications/:id/tracking`):
1. **Status banner:** `health.title` + `health.explanation` coloured by `health.severity` / `ownerOfDelay` (green on track / amber waiting on you / red delayed on our side).
2. **Stage timeline:** `stages[]` showing `completed` (tick), `current` (highlighted + health badge), `upcoming` (grey), timestamps, and `"expected: up to X hours"`.
3. **Time card:** `currentStage.elapsedHours` vs `expectedDurationHours`, plus `eta.displayText` (always rendered when ETA dates are `null`).
4. **Next step card:** `nextStep` with Upload CTA when `isActionRequiredFromCustomer`.
5. **Open actions list:** `openActions[]` + upload modal (client-side check: pdf/jpg/png ≤ 5 MB).
6. **Activity history:** `recentEvents` + `"View all"` (`GET .../events`).
7. **Chat panel:** Q&A with citations + `"Contact support"` card (using `GET /config/public`) when `escalated: true`.
8. **Source chip:** `"Based on: <title>, p.<page>"` when `explanationMeta.citations` is non-empty.

Include loading skeletons and error toasts displaying `error.message`.

## 4. Manager & Admin UX Rules

- **Manager summaries:** `"Generate summary"` calls `POST /manager/summaries` (default `stuck=true`). Render backend-computed `stats`, AI `headline`/`overview`/`patterns`/`issues`, and `"Use draft"` buttons that prefill `/manager/applications/:id/messages` with `source: "ai_draft"` for human review before sending.
- **Admin workflow editor:** Disable Publish until all `WORKFLOW_INCOMPLETE` issues (e.g. missing `slaHours`, missing descriptions) are resolved.
