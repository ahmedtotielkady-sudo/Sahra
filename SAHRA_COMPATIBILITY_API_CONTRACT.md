# Sahra Compatibility API Contract (Phase 2)

Status: contract discovery only. This document records the frontend SDK contract before replacing it. It is not evidence that the replacement API is implemented.

## Source of truth inspected
- `src/lib/db.js` (public `db` object and request transport)
- `src/lib/auth.js` (session and identity behavior)
- `package.json` (runtime dependencies)

## Current transport that must be retired
The database SDK sends JSON POST requests to:
`{VITE_API_BASE}/api/app/{VITE_PROJECT_ID}/data`

Request body shape:
`{ "action": "<operation>", ...operationParameters }`

The current transport also sends platform-specific session and telemetry headers, uses a Supabase client for realtime subscriptions, and handles platform-specific response headers/errors. The independent Sahra API must not preserve Whacka headers, token formats, endpoints, or Supabase credentials.

## Database operations exposed by the frontend

### User-scoped CRUD
- `insert(collection, data, id?, expiresAt?)`
- `insertMany(collection, rows, idField?, expiresAt?)`
- `select(collection, filters?, limit?, order?, offset?, include?)`
- `get(collection, id, include?)`
- `update(collection, id, data)` — shallow merge in the existing SDK
- `delete(collection, id)`
- `upsert(collection, data, id, expiresAt?)`

### Shared/cross-user CRUD
- `insertShared(collection, data, id?, groupId?, visibleTo?, writableBy?, writableFields?, expiresAt?)`
- `insertManyShared(collection, rows, options?)`
- `selectShared(collection, filters?, options?)`
- `selectAllShared(collection, filters?, options?)`
- `getShared(collection, id, options?)`
- `updateShared(collection, id, data, groupId?, expect?)`
- `deleteShared(collection, id, groupId?, expect?)`
- `upsertShared(collection, data, id, groupId/options?)`
- `migrateSharedToGroup(collection, ids, groupId, visibleTo?)`
- `batch(ops)` — atomic batch, up to 20 writes; supported operations are insertShared, updateShared, incrementShared, deleteShared.

Visibility modes documented in the SDK: `public`, `group`, `creator-and-admin`, `role:<name>`, and `user:<userId>`. Write policies include `admins`, `members`, `role:<name>`, `user:<uuid>`, and `anyone`; optional `writableFields` restricts mutable fields. These policies must be enforced by Sahra's server, never trusted from a client.

### Queries and aggregates
- `count`, `countShared`
- `sum`, `sumShared`
- `avg`, `avgShared`
- `groupBy`, `groupByShared`
- `search`, `searchShared`
- `history(collection, id, {limit, before})`

Filter operators documented by the SDK: `gte`, `gt`, `lte`, `lt`, `ne`, `in`, and `between`. Grouping supports field grouping and date buckets (day/week/month), optional aggregates, timezone, ordering, limit, and offset.

### Atomic operations and server-side secrets
- `increment(collection, id, field, by?)`
- `incrementShared(collection, id, field, by?, expect?)`
- `setSecret(collection, id, secret, value, options?)`
- `checkSecret(collection, where, secret, value)`
- `readSecret(collection, id, secret)`
- `clearSecret(collection, id, secret, options?)`

Secrets must be stored hashed/encrypted server-side and never returned in ordinary document reads. Failed-guess throttling is required.

### Realtime
- `subscribe(collection, callback)`
- `subscribeShared(collection, callback)`

Current implementation uses Supabase Realtime for these events. Sahra must replace this with an owned transport (for example Socket.IO or native WebSocket) with authenticated subscriptions, authorization re-checks, reconnect behavior, and event delivery after committed writes. No Supabase endpoint or key should remain in the client build.

## Authentication contract found
The frontend currently expects a user object with `id`, `email`, `displayName`, and `avatarUrl`; it persists a token and user snapshot, exposes `signIn`, `signOut`, `getCurrentUser`, `isAuthenticated`, `onAuthChange`, `isAppOwner`, and `getToken`. The sign-in UI is currently delegated to the platform modal.

Sahra must provide its own registration, login, logout/session expiry, password reset, and account recovery UX/API. The frontend owner check is only a display hint; owner/admin authorization must be derived from verified server-side roles/claims.

## Data integrity and authorization requirements before cutover
1. Never accept a client-provided wallet balance or authoritative coin total.
2. Record coin changes as immutable ledger entries with unique idempotency keys.
3. Apply ledger entry and wallet balance update in one MongoDB transaction (or an equivalent atomic design); reject duplicate idempotency keys.
4. Enforce role, ownership, room membership, visibility, and writable-field rules on the server for every read/write.
5. Validate collection names, field paths, filters, pagination, payload size, and batch operations with schemas and allow-lists.
6. Keep secrets such as JWT signing keys, MongoDB URI, owner bootstrap secret, and any payment credentials server-only.
7. Migrate exported records with stable legacy IDs and retain a migration mapping; do not invent passwords or silently grant ownership based only on an exported profile ID.
8. Realtime events must be emitted only after successful persistence and must not leak private rows.

## Compatibility and rollout sequence
1. Implement and test the Sahra auth/session API.
2. Implement the database action contract in a compatibility router, beginning with read-only operations and ordinary CRUD.
3. Implement authorization policies, atomic batch/increment, audit history, and server-side secret handling.
4. Implement wallet ledger operations as dedicated domain endpoints; do not expose generic client writes for balances/ledger.
5. Implement realtime and storage with Sahra-owned services.
6. Import the exported data into a staging database and verify record counts, references, and wallet totals.
7. Switch frontend modules in a separate PR; keep a rollback path until end-to-end tests pass.
8. Remove Supabase/Whacka dependencies and environment variables only after the replacement paths are live and verified.

## Explicitly not done
- No frontend cutover has been made.
- No data has been imported into a live Sahra database.
- No owner account has been activated or password recovered.
- No realtime or storage migration is complete.
- No production deployment or APK build has been verified.
