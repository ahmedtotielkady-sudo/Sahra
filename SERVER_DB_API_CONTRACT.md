# Sahra Database API Contract — Cutover Gate

Status: design/inventory only. This file does not enable remote mode.

## Transport currently present

Frontend `frontend/src/lib/db.js`:
- `apiCall(action, params)` currently returns `localApiCall(action, params)` unconditionally.
- The dormant legacy transport posts `{ action, ...params }` to `/api/app/:projectId/data`.
- `subscribe()` and `subscribeShared()` currently subscribe to localStorage events only.
- The dormant subscription implementation is Supabase Realtime / Whacka-specific and cannot be reused as a Sahra transport without redesign.

Backend `backend/src/data.js`:
- `POST /api/data/:collection`
- `GET /api/data/:collection`
- `PATCH /api/data/:collection/:id`
- `DELETE /api/data/:collection/:id`
- dedicated shared-room/member/message endpoints

**Decision:** do not switch the frontend to the dormant legacy route; do not remove either local guard until the contract below is implemented and tested.

## Public SDK action inventory

| SDK method family | Actions sent by frontend | Required semantics before server cutover |
|---|---|---|
| Own-row reads | select, get, selectAll | equality + comparison filters, stable ordering, offset/cursor paging, include behavior, documented result shapes |
| Own-row writes | insert, insertMany, update, upsert, delete | owner isolation, idempotent IDs, bounded bulk writes, shallow-merge semantics, expiry |
| Shared reads | selectShared, getShared, selectAllShared | public/group/creator/admin/role/user visibility rules enforced on server |
| Shared writes | insertShared, insertManyShared, updateShared, upsertShared, deleteShared | group membership, writableBy, writableFields, creator/admin policy, conditional expect |
| Aggregates | count, sum, avg and Shared variants | server-side exact aggregation with filter grammar and field validation |
| Grouping | groupBy and groupByShared | field/date grouping, timezone/weekStart, agg/order/limit/offset and next-page contract |
| Search | search, searchShared | case-insensitive matching, optional field allowlist, bounded paging |
| Counters | increment, incrementShared | atomic updates; shared increment must enforce approved writable-field policy; never expose wallet/coin fields |
| Bulk operations | batch | per-operation validation/authorization, deterministic partial-failure contract, bounded transaction semantics |
| Secrets | setSecret, checkSecret, readSecret, clearSecret | hashed/encrypted server storage, rate limiting, owner policy, no accidental secret disclosure |
| Shared migration | migrateSharedToGroup | creator authorization, group membership, per-row result contract |
| Subscriptions | subscribe, subscribeShared | authenticated cross-device event stream, reconnect/catch-up, event ordering and duplicate handling |
| History | history | explicit audit/history schema and access policy |

## Parameter and response compatibility points

- Preserve the argument normalization in `frontend/src/lib/_call-shape.js`; callers rely on legacy overloads.
- Preserve `include` link marking and linked-field stripping from `db.js`.
- `selectAll` expects keyset pages and a `{ rows, nextCursor }` response; an ordinary `items` list endpoint is not sufficient.
- Aggregate SDK methods destructure `{ count }` or `{ value }`; response envelopes must match exactly.
- `groupBy` has its own options and pagination behavior; it is not equivalent to a simple MongoDB group endpoint.
- `batch` must not silently turn failed operations into success. Define all-or-nothing vs per-operation outcomes explicitly and test the frontend's expected shape.
- Shared records must be stored with server-controlled creator/group/visibility/write-policy metadata. Never trust client-supplied ownership metadata.
- Generic data APIs must reject protected fields at every nesting level and must not mutate wallet, coin, role, owner, or admin state.

## Safe rollout sequence

1. Inventory real app call sites and collection names from the Sahra branch.
2. Define schemas and per-collection access policies; keep unknown collections denied.
3. Implement read-only adapter for one low-risk collection and test two-user isolation.
4. Add safe writes for that collection; test insert/update/delete ownership and protected-field rejection.
5. Implement shared visibility and policy tests before enabling shared methods.
6. Add aggregates, paging, search, batch, secrets, and subscriptions as separate tested increments.
7. Add opt-in local-to-server import with dry-run, backup, deduplication, ownership mapping, and rollback.
8. Enable remote mode behind a feature flag for a test cohort; monitor errors and data parity.
9. Expand only after CI and manual multi-device acceptance pass.

## Mandatory security tests

- User A cannot read, update, delete, or subscribe to User B's private rows.
- A shared group member can read only rows permitted by the selected visibility mode.
- A non-member cannot infer private group records by ID, count, search, or aggregation.
- Creator/admin/writableBy/writableFields/expect policies are enforced on every write path, including batch.
- Nested protected fields (balance, coins, walletBalance, role, isOwner, isAdmin, credentials, tokens, secrets) are rejected.
- Generic increments cannot change wallet or privileged fields.
- Bulk requests enforce row count and byte limits.
- Expired records are not returned.
- Reconnect/catch-up does not leak events across accounts or hidden conversations.
- Secret values never appear in ordinary row reads, logs, errors, or subscription payloads.

## Explicit non-claims

- No remote adapter has been enabled.
- No local data has been uploaded or migrated.
- No Whacka/Supabase dependency has been removed.
- No VPS deployment has been performed.
- This contract is not a passing test report.
