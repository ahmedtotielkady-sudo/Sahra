# Sahra server migration — verified status

This document records the migration boundary on `deploy/sahra-vps-api`. It is deliberately conservative: the app must not be switched to server mode until the frontend contract and backend routes match.

## Verified current behavior

- `frontend/src/lib/db.js` currently returns `localApiCall(action, params)` unconditionally from `apiCall` because of an `if (true)` guard. The remote transport below it is therefore unreachable in this build.
- The legacy remote transport posts to `/api/app/${PROJECT_ID}/data` with a body shaped as `{ action, ...params }`.
- The current backend data router exposes REST routes under `/api/data/:collection` and room-specific routes under `/api/rooms/:roomId/...`. It does not expose the legacy `/api/app/:projectId/data` action endpoint.
- `frontend/src/lib/local-store.js` persists records in browser `localStorage`; this is device-local storage, not shared account storage.
- `frontend/src/lib/realtime.js` implements presence with an in-memory JavaScript `Map`; it is not cross-device presence.
- `frontend/src/lib/messaging.js` now sends authenticated messaging actions to `/api/messaging`; `backend/src/messaging.js` implements direct/group channel creation, participant-checked history/send/read/hide, and catch-up reads in MongoDB.
- `messaging.onMessage()` now polls the Sahra API every 3 seconds (initial read establishes a baseline). This is a cross-device server-backed fallback, not a WebSocket push channel. Supabase SDK/token/realtime imports and helper code still remain in the module and must not be removed until the remaining realtime/catch-up paths are replaced.
- `frontend/.env.example` explicitly warns that legacy Whacka adapters remain and that the frontend must not be deployed until they are replaced.
- `backend/src/wallet.js` keeps wallet balances on the server and uses MongoDB transactions. Its own comment notes that transactions require a replica set.

## Do not do yet

1. Do not remove `@supabase/supabase-js`, `_supabase-token.js`, or the Whacka-related helper modules while imports remain.
2. Do not change the unconditional local-mode guard to remote mode. The existing remote URL and backend REST routes are not contract-compatible.
3. Do not enable client writes to wallet balance, coins, roles, owner/admin flags, or other privileged fields.
4. Do not merge PR #9 or point production users at the VPS based only on successful backend syntax checks.

## Required compatibility contract before cutover

### Database adapter

Build a server adapter that preserves the public `db.*` method signatures used by the frontend. Inventory every action and option in `db.js` and `_call-shape.js`, including:

- reads: select/selectShared, selectAll/selectAllShared, get/getShared, search/searchShared, count/countShared, sum/sumShared, avg/avgShared, groupBy/groupByShared, history;
- writes: insert/insertShared, insertMany/insertManyShared, update/updateShared, upsert/upsertShared, delete/deleteShared, deleteMany/deleteManyShared, increment/incrementShared, batch;
- shared-record authorization, includes/linked records, paging/cursors, ordering, filters, aggregates, and error semantics.

Do not emulate shared reads by returning a user's private records. Every shared collection needs an explicit access policy and server-side authorization.

### Messaging

Direct/group messaging actions now use Sahra API routes and MongoDB, with participant checks for history, send, mark-read, and hide. The current `onMessage` delivery uses 3-second authenticated polling, not push/WebSocket. Remaining work: implement shared realtime push and room-chat integration; verify attachment metadata/file access, direct-channel creation races, and multi-user ordering under load. The metadata cap is a size guard, not a complete attachment authorization system.

### Presence and room state

Presence must be shared across processes/devices and expire on disconnect/heartbeat timeout. Mic occupancy, host changes, room locks, kicks, and seat state must be server-authoritative; clients may request changes but must not unilaterally write privileged state.

### Wallet and agencies

All balance changes must be ledger-backed, idempotent, atomic, and server-authorized. Reconcile payment callbacks, agency sales, withdrawals, commissions, and owner adjustments before exposing a client-facing balance. Never migrate balances by accepting values submitted by the browser.

## Cutover checklist

- [ ] Complete frontend call-site inventory for every `db.*` action and messaging API.
- [ ] Implement and test a compatible server adapter and collection-specific authorization policies.
- [ ] Implement server-backed direct/group messaging and cross-device realtime.
- [ ] Implement shared presence and authoritative room/mic state.
- [ ] Verify MongoDB deployment supports transactions (replica set or sharded cluster).
- [ ] Add migration/export and reconciliation tooling; preserve existing users, rooms, messages, and balances.
- [ ] Run frontend production build, backend tests, API integration tests, and multi-user cross-device tests.
- [ ] Remove legacy SDKs/helpers only after all imports and runtime paths have been replaced.
- [ ] Configure HTTPS/domain and production secrets on the VPS; verify health and rollback.
- [ ] Only then enable server mode and merge the deployment PR.

## Latest implementation checkpoint

- Added `backend/src/messaging.js` and mounted it from `backend/src/server.js`.
- Hardened message writes: text messages cannot be empty, metadata is capped by key count and serialized size, and catch-up excludes conversations hidden by the requesting user and ignores invalid timestamps.
- Changed the frontend messaging action endpoint from the legacy `/api/app/:projectId/messaging` path to `/api/messaging`.
- Changed `messaging.onMessage()` to poll the Sahra API every 3 seconds instead of subscribing to the legacy Supabase `app_messages` table.
- These changes are on the migration branch only. They have not been deployed; polling behavior and API integration still require automated and multi-account testing.

## Current deployment status

The VPS has not been reached or deployed to by this workflow. No production data has been migrated. No legacy service has been disconnected. This document is a code-review checkpoint, not a claim of completed cutover.

## Room membership isolation hardening (2026-12-22)

- Room membership grants now include the MongoDB room-record `_id` (`roomRecordId`) as a generation identifier, in addition to the public room ID and owner ID.
- `roomPermission` only accepts a grant tied to the exact current room record. Recreating a room with the same public ID cannot inherit an older membership list.
- Membership add/remove and room deletion are scoped to that same room-record generation.
- New room creation no longer deletes `RoomAccess` by public room ID before attempting the insert. This avoids a duplicate-ID request deleting the current room owner's grants before the unique-index conflict is returned.
- Legacy membership rows without `roomRecordId` are intentionally not trusted by the new permission check; they must be re-created by the room owner.
- Integration tests for these database-backed cases and a CI run are still required. This change has not been deployed.

### Follow-up: safe room grant replacement

- After a new room record is successfully inserted, the unique RoomAccess row for that public room ID is replaced with the new owner, the new room-record generation ID, and an empty member list.
- This resolves the stale-row/unique-index conflict when reusing a room ID after the prior room record has been removed or expired.
- The replacement happens after Record.create succeeds, so a duplicate room creation attempt cannot clear the current room's grants. During the short interval before replacement, the generation check fails closed for old grants.
- Added a unit test for the room grant generation filter. This is not a MongoDB-backed integration test; verify room creation/grant replacement under a real MongoDB replica set before production rollout.

### Room permission testability

- Extracted `createRoomPermission()` with injectable record/access models while keeping the production `roomPermission` backed by the real Mongoose models.
- Added unit tests for missing/expired-as-missing room behavior, owner authorization without a membership query, and member lookup constrained to the exact room-record generation.
- These are isolated unit tests with fake model adapters, not MongoDB integration tests. Deployment remains blocked pending MongoDB-backed verification.

### Room grant upsert collision fix

- Exported the production `roomPermission` function required by `server.js` LiveKit route wiring; the prior non-exported binding would break the backend module import.
- Member-add now updates only the already-provisioned `{roomId, ownerId, roomRecordId}` grant row and does not upsert. This avoids a duplicate-key upsert against the unique `roomId` index when a stale generation exists, and fails closed with `ROOM_ACCESS_NOT_READY` if the expected generation row is absent.
- Added a module-export regression test. Verify room creation/grant replacement under a real MongoDB replica set before production rollout.
