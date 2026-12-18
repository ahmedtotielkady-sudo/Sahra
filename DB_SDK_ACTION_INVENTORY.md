# Sahra DB SDK Action Inventory

Status: extracted from the supplied Sahra/Whacka export's `src/lib/db.js`. This is a frontend call inventory, not an implementation claim.

## Wire protocol

The SDK posts JSON to `{VITE_API_BASE}/api/app/{VITE_PROJECT_ID}/data`:
```json
{ "action": "operationName", "collection": "collectionName" }
```
Each action adds its own parameters. The independent server must not retain this URL shape or platform headers; implement a Sahra-owned authenticated route and adapt the frontend in a separate cutover.

## Exact action names observed in db.js

### CRUD and shared CRUD
`insert`, `insertMany`, `select`, `get`, `update`, `delete`, `upsert`,
`insertShared`, `insertManyShared`, `selectShared`, `getShared`,
`updateShared`, `deleteShared`, `upsertShared`,
`migrateSharedToGroup`.

### Reads, aggregation, and history
`count`, `countShared`, `sum`, `sumShared`, `avg`, `avgShared`,
`groupBy`, `groupByShared`, `search`, `searchShared`, `history`.

### Atomic writes, batch, and secret operations
`increment`, `incrementShared`, `batch`, `setSecret`,
`checkSecret`, `readSecret`, `clearSecret`.

### Realtime token/topic discovery
`liveChannels` (internal topic/token discovery used by the old realtime client; replace it with authenticated Sahra realtime subscriptions, not a compatible Whacka token endpoint).

## Parameter and semantic requirements observed in call sites

| Operation family | Parameters / semantics |
|---|---|
| insert | `collection`, `data`, optional `id`, optional `expiresAt` |
| insertMany | `collection`, `rows`, optional `idField`, optional `expiresAt`; SDK documents max 500 |
| select / selectShared | `collection`, `filters`, `limit`, `order`, `offset`; include may be added |
| get / getShared | `collection`, `id`; include may be added |
| update | `collection`, `id`, `data`; shallow merge |
| delete | `collection`, `id` |
| upsert | `collection`, `data`, required `id`, optional `expiresAt` |
| shared insert | `collection`, `data`, optional `id`, group/visibility/write-policy options |
| shared update/delete | `collection`, `id`, optional group scope and optimistic `expect` condition |
| aggregates | `collection`, `filters`; sum/avg add `field` |
| groupBy | `collection`, `groupField`, `agg`, `field`, `filters`, `order`, `limit`, optional `offset`, `tz`, `weekStart` |
| search | `collection`, `query`, search options |
| history | `collection`, `id`, optional `limit`, `before` |
| increment | `collection`, `id`, `field`, `by` (default 1) |
| batch | `collection: "*"`, `ops`; SDK docs state up to 20 writes and only shared insert/update/increment/delete operations |
| secrets | collection/id or where selector, secret name, value/options depending on action |

Filter operators observed in SDK docs: `gte`, `gt`, `lte`, `lt`, `ne`, `in`, `between`. Shared-row visibility and write rules are server authorization rules, not trusted client input.

## Important implementation gap

The existing Sahra backend currently exposes auth, owner bootstrap, health, and a first wallet module. It does **not** yet implement this generic DB action surface, shared-row authorization, aggregates, history, secret storage, batch, or realtime. The frontend must remain on its current backend until each replacement capability is implemented and tested. Do not remove old imports or platform settings before the separate frontend migration is ready.

## Next safe implementation order

1. Define Sahra-owned schemas and collection allow-list for the actual app data.
2. Add authenticated CRUD routes with per-collection authorization; do not expose arbitrary MongoDB collection or field access.
3. Add query operators, pagination, aggregate limits, and history with tests.
4. Add shared visibility/write policies and atomic batch/increment.
5. Replace realtime and storage with owned services.
6. Migrate the frontend adapter and run end-to-end tests against staging.
