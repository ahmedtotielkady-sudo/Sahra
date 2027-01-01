# Sahra server migration compatibility audit

Status: audit only. This document does not enable server mode or change runtime behavior.

Working branch: `work/sahra-mrfqy-server-migration`

## Current verified frontend/server contract

| Area | Frontend contract | Backend contract | Status |
|---|---|---|---|
| Health | Not used as a data adapter | `GET /api/health` | Available |
| Email/password auth | `/api/auth/signup`, `/api/auth/signin` | Aliases exist; canonical `/register`, `/login` also exist | Partial; legacy identity/profile expectations still need E2E verification |
| Generic app data | `POST /api/app/:projectId/data` with action-based SDK payload | REST `/api/data/:collection` CRUD | Incompatible |
| User data subscriptions | Supabase Realtime app-data stream | No matching server push endpoint | Missing |
| Shared records | Legacy shared/group CRUD and access semantics | No generic shared CRUD; room-specific grants only | Incompatible |
| Private/family messaging | Local channel/message schema; server `/api/messaging` actions | Mongo-backed messaging actions | Partial; realtime transport and shape compatibility need tests |
| Room chat | Generic shared data + legacy room actions | Room-specific messages and room grants | Partial; caller/room data shape must be mapped |
| Wallet | Legacy data SDK patterns and wallet UI | `/api/wallet/me`, restricted admin adjustment | Not ready for migration; no verified payment/recharge workflow |
| Live voice | LiveKit client flow requests room token | Authenticated LiveKit token route | Token route exists; end-to-end room lifecycle unverified |
| OAuth/reset/invites | Legacy auth-modal routes include these flows | Not implemented | Missing |

## Critical blockers

1. `frontend/src/lib/db.js` currently returns `localApiCall(action, params)` unconditionally. Changing that guard alone would send calls to the legacy `/api/app/:projectId/data` route, which the backend does not implement.
2. The existing `/api/data/:collection` API is deliberately user-scoped and only supports a small collection allow-list. It does not implement shared visibility, group permissions, arbitrary filters, aggregation, history, batch operations, secret operations, or the legacy action response shapes.
3. `db.subscribe` and `db.subscribeShared` depend on a Supabase-compatible realtime transport. The VPS API has no equivalent app-data event stream.
4. `messaging.onMessage` has a polling fallback in server mode, but the frontend's local messaging shape and backend messaging shape still require contract tests and normalization.
5. The Android workflow currently sets `VITE_API_BASE=''` and `VITE_SAHRA_LOCAL='true'`; it builds a local edition. It also does not trigger on this migration branch.
6. The VPS currently has only a confirmed HTTP IP address in the recorded deployment state. Android production server mode needs a verified HTTPS API origin before an APK can safely target it.

## Safe migration order

1. Keep local mode and local data intact.
2. Add a versioned compatibility adapter on the backend, with explicit per-action validation and per-action authorization. Do not expose arbitrary collection CRUD.
3. Build contract tests for each frontend SDK action and each shared/room permission boundary.
4. Add server-side event delivery (or a deliberately bounded polling contract) for app-data subscriptions.
5. Add an explicit, tested local-to-server migration with idempotency and conflict reporting. Never silently delete local records.
6. Verify auth/profile mapping, messaging, rooms, wallet ledger, agencies, and voice separately.
7. Configure and verify HTTPS, then add a separate server-mode Android workflow. Keep the local workflow available.
8. Only after end-to-end tests pass, consider changing the production build target. Do not modify `main` or merge without approval.

## Validation performed for this audit

- Read the frontend data transport and local-mode guard.
- Read the frontend messaging action dispatcher and subscription fallback.
- Read backend data routes, messaging routes, server mounts, and backend README.
- Read the current Android workflow environment values and branch triggers.

No runtime files, server configuration, database records, or user data were changed by this audit.
