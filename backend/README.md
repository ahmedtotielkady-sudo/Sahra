# Sahra API — initial foundation

This is the first backend foundation, not a complete replacement for Whacka yet.

## Implemented
- MongoDB connection with fail-fast required configuration.
- Health endpoint.
- Registration and login using bcrypt password hashes.
- Signed 12-hour JWT sessions with issuer/audience validation.
- Authenticated current-user endpoint.
- One-time owner bootstrap that only succeeds when no owner exists and requires a server-side secret.
- Request validation, basic auth rate limiting, Helmet, and origin allow-list CORS.

## Configure
Set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, `CORS_ORIGINS`, and temporarily `OWNER_BOOTSTRAP_SECRET` in Railway. Never use `VITE_*` for secrets. Remove/rotate the bootstrap secret after creating the owner.

## Not implemented yet
- Whacka-compatible CRUD/data API.
- Legacy account linking and password reset/invitation flow.
- Room realtime, file storage, audio, push, payments, messaging, team/admin APIs.
- Data import and wallet ledger.

Do not point the current frontend at this API until the compatibility API and migration tests are complete.


## Wallet ledger foundation (not production-enabled yet)

- `GET /api/wallet/me` returns the authenticated user's server-side balance.
- `POST /api/wallet/adjust` is restricted to current database roles `owner` and `admin`; the caller cannot set a balance directly.
- Every adjustment writes an immutable `WalletLedger` entry and updates the wallet in one MongoDB transaction.
- A unique `(userId, idempotencyKey)` index prevents the same adjustment from being applied twice.
- Debits are conditional on sufficient balance.
- Authorization middleware now reloads the active user and current role from MongoDB on each authenticated request, so role removal takes effect without waiting for a JWT to expire.

### Important deployment prerequisite

MongoDB transactions require a replica set or sharded cluster. A standalone MongoDB server will reject the wallet adjustment transaction. Configure a replica-set-capable MongoDB deployment before enabling this endpoint. The wallet routes have not yet been run against a live database, and no existing exported wallet rows have been imported. Do not use this initial adjustment endpoint as the final recharge/payment integration: payment verification, agency rules, host salary, refunds, and domain-specific audit metadata still need dedicated server-side workflows.


## Legacy export importer (staging snapshots only)

The supplied export contains JSON collections named `gifts`, `messages`, `packages`, `profiles`, `requests`, `rooms`, `settings`, and `wallet`. The importer stores these as immutable legacy snapshots in the `LegacyRecord` collection, keyed by original collection and record ID. It does not create login accounts, grant owner privileges, or turn exported wallet rows into spendable balances.

Dry-run (default):
```sh
npm run import:legacy -- /path/to/export/data
```

Apply only to a staging database:
```sh
SAHRA_IMPORT_MODE=staging npm run import:legacy -- /path/to/export/data --apply
```

The importer is idempotent: existing `(collection, legacyId)` records are not overwritten. It validates collection names, JSON shape, record IDs, file size, row count, and rejects obvious credential-like fields. It processes records in bounded batches.

Do not run against production. The import is a preservation step only; a separate reviewed migration must map each legacy collection into its final Sahra domain model. In particular, exported `wallet.json` rows are transaction/history snapshots, not an authoritative current balance. Reconcile balances from verified records before any wallet credit is issued.


## Authenticated data API — first implementation slice

The backend now mounts `backend/src/data.js`:

- `POST /api/data/:collection` creates a user-owned record.
- `GET /api/data/:collection` lists the signed-in user's records; optional `id` and bounded `limit` are supported.
- `PATCH /api/data/:collection/:id` shallow-merges a record owned by the signed-in user.
- `DELETE /api/data/:collection/:id` deletes only a record owned by the signed-in user.

The initial collection allow-list is `gifts`, `messages`, `packages`, `profiles`, `requests`, `rooms`, and `settings`. This slice deliberately does not expose the legacy `wallet` collection, shared/cross-user rows, arbitrary filters, aggregation, history, batch writes, or secret operations. Sensitive fields such as credentials, role flags, and client-written balances/coin totals are rejected recursively. Record payloads are limited to 48 KiB and list results to 100 rows.

**Compatibility warning:** these are Sahra-owned REST routes, not yet a drop-in replacement for the old `db.js` action transport. Do not switch the frontend to them until the adapter and shared authorization model are implemented and end-to-end tested. This first CRUD slice is intentionally user-scoped; it is not yet sufficient for room-wide chat, public rooms, agency data, or administrative shared views.


## Sahra room API — current migration slice

The frontend room directory and room lifecycle use the authenticated Sahra API:

- `GET /api/rooms` lists active rooms and resolves host identity from the user database.
- `GET /api/rooms/activity` returns active-room message counts for the home screen.
- `POST /api/data/rooms` creates a room owned by the current account. The API allows app owners/admins, active hosts, or users enabled by the owner setting. A partial unique MongoDB index enforces at most one active room per account, including concurrent create requests.
- `PATCH /api/data/rooms/:id` and `DELETE /api/data/rooms/:id` update or remove a room. Deletion also removes its access grant and stored room messages.
- `POST /api/rooms/:roomId/join` grants a signed-in user access to an active room unless the room owner has kicked them.
- `GET /api/rooms/:roomId/messages` and `POST /api/rooms/:roomId/messages` read and send authenticated text/voice messages.
- `DELETE /api/rooms/:roomId/messages/:messageId` allows the message author, room owner, or app owner/admin to remove a message.

Message sending enforces room closure, kicked-user, mute, and chat-lock rules on the server. Sender identity and display name are derived server-side, never trusted from client-supplied fields. Voice messages accept HTTPS media URLs only; the media upload flow must supply a stable HTTPS URL. The room screen polls the message endpoint every five seconds while realtime delivery is not yet implemented.

The backend explicitly waits for the room and room-access MongoDB indexes before listening. This is required for the one-active-room-per-account and unique room-access guarantees.

Profile reads and edits use `GET /api/profile/me` and `PATCH /api/profile/me`; `GET /api/profile/stats` supplies message and voice-message counts. The API owns role and ban state; clients can update only display name, HTTPS avatar URL, and an initially selected country. A country becomes locked after the first successful selection.

This is not a production cutover by itself. Validate all routes against a configured staging API and a replica-set-capable MongoDB before release. Existing legacy room records and memberships are not automatically migrated by these routes.


## LiveKit voice token endpoint

Configure these server-only Railway environment variables (never put the API secret in the frontend):

- `LIVEKIT_URL=wss://your-project.livekit.cloud`
- `LIVEKIT_API_KEY=...`
- `LIVEKIT_API_SECRET=...`

Authenticated room owners and explicitly added room members can request a one-hour token:

`POST /api/rooms/:roomId/livekit-token`

The API checks Sahra room membership before signing the token. The room name is derived server-side as `sahra-<roomId>`; the participant identity is the opaque Sahra user ID. The endpoint returns `serverUrl`, `roomName`, `identity`, `token`, and `expiresIn`. It returns 503 until all three server environment variables are configured. This is token issuance only; the frontend still needs the LiveKit client SDK and microphone/room lifecycle integration.
