# Sahra frontend source import

This folder contains the original exported React/Vite application source, preserved for migration.

## Important status
- Package metadata is renamed to `sahra-frontend`.
- Original UI/source files are preserved.
- The original app still contains Whacka-dependent auth, data, storage, realtime, payment and related adapters.
- The Sahra backend and standalone LiveKit helper are not yet wired into the original room UI.
- This is an import bundle for the migration branch, **not a production-ready independent Sahra build**.

## Local build
Run `npm install`, then `npm run build`.

Before deployment, migrate `src/lib/auth.js`, `src/lib/db.js`, realtime/storage/payment modules and all call sites to Sahra endpoints. Remove legacy Whacka references only after each capability has a tested replacement.
