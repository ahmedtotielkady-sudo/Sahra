# Sahra frontend/backend API compatibility audit

Audit target: `deploy/sahra-vps-api`
Purpose: record the concrete contract mismatch before switching the frontend from local storage to the VPS API.

## Executive finding

The frontend database SDK is **not compatible** with the current backend data routes. Do not remove the local-mode guard or point the frontend at the backend as a standalone change.

## Frontend data SDK contract

The public methods in `frontend/src/lib/db.js` include:

- Reads: `select`, `get`, `selectAll`, `selectAllShared`, `selectShared`, `getShared`, `history`, `count`, `countShared`, `sum`, `sumShared`, `avg`, `avgShared`, `groupBy`, `groupByShared`, `search`, `searchShared`.
- Writes: `insert`, `insertMany`, `update`, `delete`, `upsert`, `insertShared`, `insertManyShared`, `updateShared`, `deleteShared`, `batch`, `upsertShared`, `increment`, `incrementShared`, `migrateSharedToGroup`.
- Server-held secrets: `setSecret`, `checkSecret`, `readSecret`, `clearSecret`.
- Subscriptions: `subscribe`, `subscribeShared`.

The SDK's remote transport currently posts action-shaped requests to:

`POST /api/app/:projectId/data`

However, `apiCall()` currently returns `localApiCall(action, params)` unconditionally. Therefore the remote transport is not active in this build.

## Backend data routes currently implemented

In `backend/src/data.js`:

- `POST /api/data/:collection` — create one owned record.
- `GET /api/data/:collection` — list the caller's owned records, with a simple optional ID and limit.
- `PATCH /api/data/:collection/:id` — patch one owned record.
- `DELETE /api/data/:collection/:id` — delete one owned record.
- `GET /api/rooms/:roomId/shared` — authorized shared-room read.
- `POST|DELETE /api/rooms/:roomId/members[/:userId]` — owner-managed room membership.
- `GET|POST /api/rooms/:roomId/messages` — authorized room messages.

The backend collection allowlist is currently: `gifts`, `messages`, `packages`, `profiles`, `requests`, `rooms`, `settings`.

## Blocking mismatches

1. **Transport mismatch:** frontend sends one action-dispatch POST to `/api/app/:projectId/data`; backend exposes REST routes under `/api/data/:collection`.
2. **Local-only switch:** frontend `apiCall()` short-circuits to `localApiCall()`; its subscriptions short-circuit to `subscribeLocal()`.
3. **Missing query semantics:** backend list route does not implement frontend filters, sort/order, offset/keyset paging, include, search, aggregates, grouping, or history.
4. **Missing write semantics:** backend does not implement frontend bulk writes, upsert, atomic field increments, conditional `expect`, shared visibility/group policies, or migration operations.
5. **Shared data authorization:** the backend's current generic records are owner-scoped. The frontend's shared APIs require explicit visibility, group membership, and per-row write rules. These cannot safely be emulated by simply returning all rows.
6. **Secrets:** the frontend expects server-held secret operations; no matching routes are mounted in the inspected backend.
7. **Realtime:** `frontend/src/lib/realtime.js` implements process-local presence. It cannot represent users on other devices or backend processes.
8. **Messaging:** `frontend/src/lib/messaging.js` still imports Supabase and its realtime flow. The current backend room-message endpoints are not a replacement for direct/group messaging channels and catch-up semantics.
9. **Collections:** the current backend allowlist is too narrow to be assumed to cover every collection used by the frontend.

## Security requirements for the adapter

- Derive the caller identity only from the verified server token; never accept owner/user identity from client payload as authority.
- Keep wallet balances, coin movements, roles, owner/admin flags, and agency settlement server-authoritative. The current forbidden-field validation is a useful baseline, not a complete authorization model.
- Shared reads and writes must check membership/visibility and row-level policy on every request.
- Batch operations must be atomic if the frontend contract promises all-or-nothing behavior.
- Counters and wallet mutations must be atomic and idempotent where applicable.
- Never expose stored secrets in ordinary record reads.
- Validate collection names and document size; do not replace the allowlist with unrestricted collection access.

## Recommended implementation sequence

1. Inventory actual frontend call sites and collection names, then map each to the intended ownership/shared policy.
2. Define a versioned server API contract matching the SDK semantics (or a deliberate compatibility adapter); include request/response/error shapes.
3. Implement and test owned CRUD and filtered reads first.
4. Implement shared records and their authorization rules; add batch/conditional/increment semantics with database-level atomicity.
5. Implement messaging and cross-device realtime using a shared server transport; do not label local Maps as realtime.
6. Move the frontend SDK to the new transport behind an explicit feature flag and run integration tests against a disposable database.
7. Only after all callers pass, remove local-store/Supabase/legacy Whacka dependencies that are no longer imported.
8. Migrate existing user data with a verified export/import and reconciliation; do not delete the old source until counts and sample records match.
9. Deploy behind HTTPS, validate health/auth/data/realtime/wallet, then perform a controlled cutover.

## Current deployment status

- This audit is repository analysis only.
- No VPS login or deployment was performed.
- No user records were migrated or deleted.
- No Whacka/Supabase production traffic was proven stopped.
- PR #9 must remain unmerged until the compatibility work and tests are complete.
