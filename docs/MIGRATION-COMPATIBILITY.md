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


## Follow-up messaging contract check

- The frontend server-mode dispatcher posts the same action envelope used by the backend: `{ action, ...params }` to `POST /api/messaging`.
- The backend response objects use camelCase fields (`channelId`, `senderId`, `createdAt`), which matches the server-mode frontend consumers. The legacy `fromRow` snake_case converter is only used by the old Supabase Realtime path.
- Server-mode `onMessage` currently polls the authenticated REST history endpoint every 3 seconds. This is a temporary fallback, not push realtime. It establishes a baseline on subscription and then emits newly observed message IDs.
- Added focused unit coverage for group/message validation and response view shapes in `backend/test/messaging-contract.test.js`.
- Exported the existing schema/view helpers from `backend/src/messaging.js` so the tests can exercise the actual production contract rather than duplicated test-only schemas.

## Latest work on this branch

- Added messaging contract unit tests.
- Added the migration branch to the backend workflow push trigger.
- GitHub Actions currently reports no workflow run for the latest push; test execution is therefore **not yet verified**.


## Family route input hardening

- Added ObjectId-format validation before database lookups on family status changes and family message read/send routes.
- Added the same family-ID validation to member removal, which already validated the target user ID.
- Invalid family identifiers now return the route's explicit `400 INVALID_FAMILY_ID` response instead of reaching Mongoose and potentially becoming an internal cast error.
- This is a narrow input-validation hardening change only. It does not alter family membership rules, close/delete behavior, or frontend mode.
- GitHub Actions has not yet reported a run for this commit, so automated execution remains unverified.


## Room authorization contract tests

- Added `backend/test/room-permissions.test.js` against the production `createRoomPermission` helper.
- Covers owner access without a member grant, explicit member grants, denial without a grant, and denial when the room record is missing/expired.
- Member grants are asserted against the exact room record generation (`roomId`, `ownerId`, and `roomRecordId`), preventing a stale grant from authorizing a replacement room with the same logical ID.
- These are isolated unit tests with mocked model methods; they do not replace HTTP-level tests against MongoDB or a deployment.
- GitHub Actions execution has not yet been observed for the latest commit; test status remains unverified.


## LiveKit authorization review

- Confirmed the token route requires Sahra authentication and calls the same room-permission helper used by room data routes before issuing a LiveKit credential.
- Confirmed missing room access returns `404 ROOM_NOT_FOUND`; LiveKit credentials are not generated on that branch.
- Confirmed LiveKit API credentials remain server-side and the route requires a `wss://` server URL.
- Exported the existing room-ID schema check as `isValidLiveKitRoomId` and added unit coverage for whitespace-only, missing, and oversized identifiers.
- Existing token tests inspect the signed JWT payload for the requested room and user identity, publish/subscribe grants, and a one-hour expiry ceiling.
- Important remaining product/security decision: the current token grants `canPublish: true` to every authorized room member. It does not yet implement mic-seat ownership, host-only moderation, or per-role publish restrictions. Do not interpret room membership as proof that a user should be allowed to speak.
- The frontend voice client requests a token from the Sahra API and does not contain LiveKit API secrets. It disconnects the LiveKit room if connection or optional microphone activation fails.
- GitHub Actions still has no observed run for the latest commit; automated test execution remains unverified.
