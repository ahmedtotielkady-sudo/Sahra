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
