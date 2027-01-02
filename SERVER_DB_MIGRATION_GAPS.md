# Sahra Database Migration Gap Analysis

Branch: `deploy/sahra-vps-api`

## Executive finding

The frontend database SDK is still in local-only mode. In `frontend/src/lib/db.js`, `apiCall()` immediately returns `localApiCall(action, params)` behind an unconditional `if (true)`; the subscription path also returns local subscriptions behind an unconditional local-mode guard. The legacy remote request is an action-shaped POST to `/api/app/:projectId/data`.

The current backend in `backend/src/data.js` exposes a different REST interface:
- `POST /api/data/:collection`
- `GET /api/data/:collection`
- `PATCH /api/data/:collection/:id`
- `DELETE /api/data/:collection/:id`

These interfaces are not interchangeable. Do not remove the local-mode guards or switch the app to remote mode until a tested compatibility adapter exists.

## Confirmed mismatches

1. **Transport mismatch**: frontend sends `{ action, ...params }` to `/api/app/:projectId/data`; backend expects collection-specific REST paths and different request/response shapes.
2. **Collection coverage**: backend currently allows only `gifts, messages, packages, profiles, requests, rooms, settings`. The frontend SDK is generic and documents/use-cases include many other collection names.
3. **Operation coverage**: the local store supports select/get/insert/insertMany/update/upsert/delete/deleteMany/count/sum/avg/search/increment/groupBy/history/batch and secret operations. The backend data router currently exposes only basic insert/list/update/delete plus dedicated room routes.
4. **Shared data semantics**: frontend public API includes Shared variants and options such as groupId, visibleTo, writableBy, writableFields, include, conditional expect, and shared migration. The current generic backend CRUD does not implement these authorization semantics.
5. **Pagination and aggregation**: frontend has selectAll keyset paging and aggregate/groupBy expectations; backend GET currently applies a simple capped limit and returns an `items` envelope.
6. **Subscriptions**: frontend local subscriptions are device-local. The backend has no general cross-device data subscription transport. Existing local in-memory realtime maps cannot synchronize multiple server processes/devices.
7. **Secrets**: local-store secret actions are placeholders, while the backend generic data routes do not provide the SDK's set/check/read/clear secret contract.
8. **Wallet protection**: generic record writes must never become a path to change balances, coins, wallet state, roles, ownership, or admin flags. Keep wallet mutations in dedicated server-authoritative endpoints with atomic/transactional rules.
9. **Identity and ownership**: local storage is scoped by browser profile, not server account. A migration must define ownership and import policy rather than silently upload every local record or merge records across users.

## Required compatibility work before cutover

- Create an explicit action/parameter/response contract for every public `db.*` method and its shared counterpart.
- Inventory actual frontend call sites and collection names, including room, profile, gift, package, request, agency, family, and messaging flows.
- Implement only approved server-side operations, with per-collection read/write authorization and field-level policy.
- Implement shared visibility and write policies only after their membership/group model is defined and tested.
- Add stable pagination, filtering, sorting, aggregation, and bounded bulk operations.
- Add server-backed subscription delivery (WebSocket/SSE or an approved polling contract) with reconnect/catch-up behavior.
- Define secure secret storage and comparison endpoints; never return secret values except under explicit owner policy.
- Add account-isolation tests using at least two users, including attempts to read/update/delete one another's private records.
- Add wallet regression tests proving generic data endpoints cannot alter balances or privileged fields.
- Design an opt-in migration/import with deduplication, ownership mapping, backup, dry-run, and rollback.
- Only then switch one low-risk feature behind a feature flag, verify production telemetry, and expand gradually.

## Explicitly out of scope for this checkpoint

- No local-mode guard was changed.
- No production data was migrated.
- No VPS deployment was performed.
- No claim is made that the latest changes passed CI or integration tests.
- PR #9 remains unmerged until compatibility and security checks are complete.

## Source files reviewed

- `frontend/src/lib/db.js`
- `frontend/src/lib/_call-shape.js`
- `frontend/src/lib/local-store.js`
- `backend/src/data.js`
- `backend/src/server.js`
- `frontend/src/lib/messaging.js`
- `backend/src/messaging.js`

