# Sahra independent-backend migration audit

Date: 2026-12-13
Base branch: `main`
Base commit: `27d4d29512515be9f18dff70f19f4bae1ce06aa0`

## Status

This is an audit and migration plan only. No production service has been replaced, no user data has been imported into a new database, and no live app has been changed.

## Findings from the supplied export

- The frontend is a Vite + React application.
- The runtime platform SDK is spread through `src/lib/`, not limited to branding.
- Authentication uses platform-hosted modal and API endpoints.
- CRUD requests use `POST {VITE_API_BASE}/api/app/{VITE_PROJECT_ID}/data`.
- Realtime uses a Supabase client and platform-issued tokens.
- File uploads/downloads, audio, push, payments, messaging, team, triggers, AI, and other capabilities call platform API routes.
- The export includes data snapshots and stored media. The export README states that passwords are not included.

## Data snapshot inventory

| Collection | Records |
|---|---:|
| gifts | 8 |
| messages | 4 |
| packages | 1 |
| profiles | 3 |
| requests | 12 |
| rooms | 3 |
| settings | 1 |
| wallet | 15 |

Additional export files: people/users.csv, people/team.csv, people/groups.csv, and files/index.csv with stored media under files/.

## Critical identity migration constraint

The export contains profile records and user identifiers, but does not contain password hashes or reusable credentials. The owner profile is present in the profiles snapshot, while the team.csv snapshot has no team login rows. Do not attempt to recreate passwords, silently grant owner access based only on a client-side ID, or expose imported private records.

Required migration behavior:
1. Preserve each legacy user ID as `legacyUserId`.
2. Create a new account identity and require password reset / invitation flow.
3. Link the new identity to the legacy profile only after verified email ownership or an administrator-approved recovery process.
4. Bootstrap the owner through a one-time server-side setup secret stored only in deployment secrets; never ship it in Vite variables.
5. Re-issue all sessions and revoke old platform sessions after cutover.

## Required replacement architecture

- Backend: Node.js + Express (or Fastify), server-side validation, rate limits, secure password hashing, JWT/session rotation, role checks, and audit logs.
- Database: MongoDB with unique indexes and transactions for wallet/coin mutations; wallet balance changes must be ledger-backed and idempotent.
- Realtime: Socket.IO or a dedicated realtime provider controlled by Sahra. Authorize every room/channel subscription on the server.
- File storage: private object storage with signed upload/download URLs; migrate file references from platform URLs to Sahra-owned object keys.
- Payments: do not copy old payment state into a new provider as proof of payment. Reconcile historical records and configure a new provider separately.
- Secrets: all database, JWT, storage, and provider secrets stay on the server. No service-role key or private secret may use a `VITE_` variable.

## Frontend migration order

1. Introduce a Sahra-owned API client and server contract.
2. Replace `src/lib/auth.js` and `auth-modal.js` with Sahra registration, login, reset, and owner bootstrap.
3. Replace `src/lib/db.js` with a compatibility adapter implementing the exact CRUD operations used by app hooks/pages; preserve filters, sorting, pagination, and shared/private access semantics.
4. Replace realtime token issuance and subscriptions.
5. Replace storage, audio, push, messaging, payments, team, triggers, and auxiliary platform routes as individually required by actual app imports.
6. Remove platform-only host bridge, visitor checks, badge/branding injection, analytics/error reporting, and platform-specific OAuth flows.
7. Migrate media URLs and verify all pages against the new API.
8. Run build, automated tests, authorization tests, wallet concurrency/idempotency tests, and a staged data import before cutover.

## Non-negotiable data safety checks

- Keep the original export immutable.
- Import into a separate staging database first.
- Compare record counts and stable IDs before and after import.
- Preserve timestamps, ownership, visibility, group IDs, and media references.
- Verify wallet totals and each ledger entry; never derive balances by summing arbitrary client-supplied values.
- Test owner, agent, and ordinary-user access boundaries.
- Do not delete or overwrite the legacy data until the new service passes acceptance tests and a rollback backup exists.

## Build and import status (updated 2026-12-13)

- GitHub Actions run `49054863647` completed successfully for the frontend import workflow.
- Source extraction, `npm ci`, and `npm run build` all passed.
- The post-build cleanup step passed explicit checks that `frontend/node_modules` and `frontend/dist` do not exist.
- The workflow committed the imported source in commit `764c55c7fd9fd05aad4c44a29eeeb53351ea69b4`.
- A recursive Git tree inspection of that commit also found no tracked `node_modules/` or `dist/` paths.

This verifies the import/build/cleanup pipeline only. It does not verify a full frontend-to-Sahra API migration, production database import, authentication cutover, room lifecycle, realtime chat, LiveKit microphone connection, or wallet end-to-end behavior. Those remain release gates.

## Build/import checkpoint (updated 2026-12-14)

- Frontend import workflow run `49218534503` completed successfully for commit `2bbbe66a4ba7fb120be16c9d26ffb9ff60e8b2d1`.
- The imported React/Vite source is present under `frontend/src`; its production build passed in the import workflow.
- The Android artifact currently available is from the earlier commit `2234f2560f760d57ead9e231b696c0e14d49635a` (workflow run `49197530534`, artifact `Sahra-Android-APK`, 4,018,582 bytes). It predates the successful frontend import and is not verified as the current imported app.
- The current frontend still imports the Whacka-hosted auth modal and Whacka data transport; the Supabase realtime client also remains in the frontend dependency graph.
- The Sahra backend currently has basic email/password auth, user-scoped CRUD, a guarded wallet ledger foundation, room membership/message routes, and a LiveKit token endpoint. The README explicitly marks these as incomplete and not yet a drop-in replacement.
- No frontend auth/data cutover, live database import, realtime migration, production deployment, or APK build from the imported frontend has been verified. Keep the old integration and exported data intact until the Sahra replacements pass end-to-end tests.

## Auth compatibility checkpoint — 2026-12-14 (latest)

- Added `/api/auth/signup` and `/api/auth/signin` aliases that route to Sahra's email/password registration and login handlers. Canonical `/register` and `/login` endpoints remain available.
- Signup accepts the imported form's optional display name and derives an initial label from the email prefix. Sahra still enforces a minimum 10-character password.
- Updated the imported auth modal's signup validation and English, Arabic, Portuguese, and Spanish messages to match the 10-character server rule.
- Android workflow passes `VITE_API_BASE` from the GitHub Actions repository variable `SAHRA_API_URL`.
- Backend checks for commit `1470632610fbb77b4f78c5ab188e75a85c8ceb22` completed successfully.
- Android APK builds for commits `1470632610fbb77b4f78c5ab188e75a85c8ceb22` and `fd53b9aaf48f72257735d22f4f82f6d794e3a274` were still running at the time of this checkpoint; no artifact is claimed.
- Current commit `9cc9d108a82f04a5018a5d6b881411d4c30ced25` has fresh backend and Android workflows running.
- Remaining blockers: frontend auth module and headers still use Whacka identity storage and platform-token fallback; password reset and OAuth/one-time-code routes are not implemented by Sahra; Supabase realtime remains in the imported frontend; the backend data contract is not yet a full replacement for the platform data API.
- Do not remove legacy SDK modules, delete export archives, or merge/publish until auth, user data, rooms, wallet, realtime, and voice flows have replacement implementations and end-to-end tests.
## Auth validation test checkpoint — 2026-12-14

- Extracted Sahra email/password input schemas and optional display-name normalization into `backend/src/auth-validation.js`; the registration route now uses the shared normalizer and schema.
- Added `backend/test/auth-validation.test.js` covering valid registration, optional display-name fallback, the 10-character minimum, malformed email rejection, and login input validation.
- Backend job for the new validation module and tests on commit `197c54a36e2b335958f81312acad14ec2246b5cc` completed successfully.
- The `frontend-voice` job in the same workflow and the Android APK build were still running when this note was recorded. No APK for this commit is claimed yet.
- Prior verified APK artifact remains attached to run `49218970101` (commit `fd53b9aaf48f72257735d22f4f82f6d794e3a274`), which predates the latest password validation and auth-test changes.
- Continue treating Whacka auth/session storage and Supabase realtime as migration blockers; do not delete the legacy modules or merge/publish until replacements and end-to-end flows are verified.
## Frontend/backend contract gap — 2026-12-14

- Confirmed `frontend/src/lib/db.js` sends all database operations to `POST /api/app/${'${PROJECT_ID}'}/data` using an action-based RPC contract (`insert`, `insertMany`, `select`, `get`, `update`, `delete`, `upsert`, shared operations, batch, history, etc.).
- Current Sahra backend `backend/src/data.js` instead exposes REST endpoints under `/api/data/:collection` and dedicated `/api/rooms/:roomId/...` routes. It does not currently implement the imported SDK RPC route or its full shared-data permissions, filtering, aggregation, batch, and history semantics.
- Realtime in the imported frontend still initializes Supabase (`@supabase/supabase-js`) and relies on `_supabase-token.js`, `_realtime-options.js`, and related Whacka/Supabase token handling. Sahra's LiveKit token endpoint covers voice authorization only; it is not a replacement for database change notifications.
- Therefore, successful APK compilation and email/password tests do not yet verify rooms, feeds, messages, shared collections, wallet UI integration, or realtime against Sahra. Keep Whacka/Supabase code intact until a compatible API/realtime implementation is built and end-to-end tested.
- Next safe implementation stage: inventory the app's actual `db.*` call sites and collections, define the minimum Sahra contract for the app's core room/profile/message flows, then implement and test that contract before changing the frontend transport.
## Core feature contract inventory — 2026-12-14

- Room creation in `frontend/src/pages/Home.jsx` uses `db.insertShared('rooms', ...)` with public visibility and app group `key:app`; room listing is `useLiveShared('rooms')` in `frontend/src/hooks/useApp.js`.
- Room chat in `frontend/src/pages/Room.jsx` writes public shared `messages` records with `writableBy: 'anyone'`, reads them through `useLiveShared`, and uses shared update/delete operations for moderation. The backend currently has dedicated `/api/rooms/:roomId/messages` routes with a narrower `{text}` payload and requires explicit room membership; it is not a compatible replacement for the existing room chat contract.
- Room moderation/management in the frontend updates shared room records directly (`isActive`, `chatLocked`, room settings and moderation lists) and deletes shared room records. Backend currently offers membership management but no matching room create/list/patch/delete API.
- Wallet is a hard blocker: `useWalletRaw` currently calculates balance from shared `wallet` rows, and the gift flow in `Room.jsx` batches client-supplied wallet debits/credits with a message write. Sahra backend intentionally does not allow `wallet` in the generic data collection allowlist and rejects protected balance/role fields; its `/api/wallet/adjust` is admin-only and uses an immutable ledger. Do NOT open generic wallet writes or trust client-provided gift prices/credits. The safe replacement must be one server-validated gift transaction that reads gift price, checks sender funds, credits the eligible host, debits sender and writes the gift message atomically with an idempotency key.
- Profile/settings/packages/requests/gifts and agency/admin flows also use shared collection operations and Supabase realtime; they need a permission-by-permission mapping before the generic legacy SDK can be removed.
- Migration order: (1) implement/test room list/create/join/update/close/delete + membership and message APIs; (2) add a server-authoritative gift transaction and wallet ledger/history; (3) replace shared hooks with Sahra reads plus a Sahra realtime transport; (4) migrate profiles/settings/packages/requests/admin/agency; (5) only then remove Whacka/Supabase modules and run end-to-end tests.
- Latest verified Android artifact is run `49219352846`, artifact `Sahra-Android-APK`, 4,042,679 bytes, commit `529535f815f31c03b21e4f44acf3087435febc2c`. This is a successful compile artifact only; it does not certify the feature integrations above.