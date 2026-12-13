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
