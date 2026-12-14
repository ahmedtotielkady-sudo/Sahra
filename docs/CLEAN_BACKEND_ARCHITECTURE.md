# Sahra clean backend architecture decision

Status: implementation plan; not deployed.

## Decision

Use a private Node.js API service on Railway as the application origin, MongoDB Atlas `SahraDB` as the database, and a Cloudflare Worker as the public API gateway in front of the Railway origin.

This is intentional: the current backend uses Express, Mongoose, MongoDB transactions, and LiveKit's Node server SDK. The checked-in Cloudflare Worker entry point imports the Node server and calls `listen()`; that is not a valid proof of a Workers-native deployment. MongoDB's normal Mongoose connection must not be assumed to work inside the Workers runtime.

The public app should call one stable Cloudflare API hostname. Cloudflare forwards requests to the private Railway origin. The origin must reject direct public traffic where practical (for example, require a gateway shared secret header stored only as a Railway secret and Cloudflare Worker secret).

## Clean start requirements

- Do not execute `backend/src/import-legacy.js`.
- Do not copy legacy users, rooms, messages, wallets, balances, or sessions.
- Do not delete or modify the old server or old database.
- Use only the new Sahra application database/collections. Confirm the target database is clean before first production use; never drop collections automatically.
- Create the first owner through the one-time server-side bootstrap endpoint and rotate/remove the bootstrap secret immediately afterward.
- Keep MongoDB URI, JWT secret, owner bootstrap secret, gateway secret, and LiveKit credentials in deployment secrets only.
- Keep the old service available until the new app passes acceptance tests and a rollback check.

## Required environment variables

Railway origin:
- `MONGODB_URI` — connection string targeting `SahraDB`.
- `JWT_SECRET` — random secret, at least 32 characters.
- `OWNER_BOOTSTRAP_SECRET` — temporary one-time setup secret.
- `CORS_ORIGINS` — exact frontend origins.
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — only when voice is configured.
- `CLOUDFLARE_GATEWAY_SECRET` — shared secret checked by the origin.

Cloudflare Worker:
- `ORIGIN_API_URL` — Railway API origin.
- `ORIGIN_GATEWAY_SECRET` — same value as Railway's gateway secret.

No secret may be placed in frontend `VITE_*` variables or committed to Git.

## Release gates

1. Replace the current Worker entry point with a small gateway/proxy; do not import or boot Express/Mongoose inside Workers.
2. Add origin gateway authentication and health forwarding.
3. Deploy the Node API to Railway and configure secrets.
4. Confirm Atlas connectivity and indexes against the new database without importing old data.
5. Test registration, login, current-user, owner bootstrap, room ownership/membership, wallet transaction/idempotency, and LiveKit token issuance.
6. Deploy the Cloudflare gateway and verify the public health endpoint and API forwarding.
7. Replace frontend platform SDK calls only after the compatibility adapter, realtime, storage, and authorization tests pass.
8. Keep the previous backend untouched until the full acceptance suite passes.

## Known gaps in the current backend

- The existing `worker.js` starts the Express server through `cloudflare:node`; it needs to become a gateway rather than the application server.
- The backend does not yet implement the full frontend compatibility contract documented in `SAHRA_COMPATIBILITY_API_CONTRACT.md`.
- Realtime, object storage, password reset/recovery, and complete payment/agency/salary workflows are not implemented.
- Wallet adjustments require MongoDB transactions; verify the Atlas deployment supports replica-set transactions before enabling them.
- The frontend has not been switched to the new API.
- No deployment, live database connection, owner account, or end-to-end acceptance test is claimed by this document.
