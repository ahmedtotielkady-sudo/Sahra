# Sahra frontend import and migration status

## Source export inspected
- Original React/Vite export: 157 files (149 under `src/`), approximately 2.1 MiB.
- The export is available as a local archive in the working session, but it has not been committed into this repository.
- The repository's current `frontend/` directory is only a standalone LiveKit client helper, not the original application.

## Confirmed platform dependencies in the exported source
A source scan found Whacka references in 39 source files. Examples include:
- `src/lib/auth.js`, `auth-modal.js`, `team.js`: platform authentication and owner/team identity.
- `src/lib/db.js`, `realtime.js`: platform data API and realtime subscriptions.
- `src/lib/storage.js`, `download.js`: platform file storage/download bridge.
- `src/lib/payments.js`, `push.js`, `messaging.js`, `triggers.js`: platform-dependent capabilities.
- `src/hooks/useApp.js`: hard-coded public storage image URLs.
- `src/main.jsx`, `src/lib/_branding.js`, `_platform-auth.js`, `_visitor-check.js`: platform host and branding checks.

Removing strings or changing the visible brand alone would not make the app independent. These adapters must be replaced with tested Sahra APIs, and their UI call sites must be migrated.

## Current repository backend
The migration branch contains:
- Sahra registration/login and one-time owner bootstrap endpoints.
- Owner-scoped generic data endpoints.
- Wallet endpoints and ledger model.
- Room membership/message authorization endpoints.
- LiveKit server token endpoint and a standalone LiveKit browser helper.

The current generic data API is not a drop-in replacement for the exported Whacka SDK. It does not yet implement all legacy SDK operations, realtime delivery, object storage, push notifications, payment callbacks, email, AI, or team workflows.

## Security and data migration
- Do not trust a client-side owner ID or role.
- The exported CSV/data snapshot does not provide password hashes. Existing users need a secure account recovery / invitation flow; passwords cannot be reconstructed from the export.
- Legacy balances must not be imported as spendable funds without reconciliation against authoritative transaction records.
- Configure MongoDB, JWT, owner bootstrap, LiveKit credentials and allowed origins as server-side environment variables only.

## Release gate
Do not deploy this source as a standalone production app or publish an APK until:
1. Original frontend source is committed and builds reproducibly.
2. Auth, owner bootstrap, rooms, chat, wallet, storage and realtime are migrated and integration-tested.
3. Legacy Whacka references are either removed or explicitly justified (for example, harmless historical comments).
4. Data import is reconciled and tested on staging.
5. A staging deployment passes end-to-end tests.

This file records verified blockers; it does not claim the original frontend has been migrated or deployed.
