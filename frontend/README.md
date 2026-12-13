# Sahra frontend

This directory contains the imported React + Vite frontend source for Sahra.

## Source and build

- Application source: `src/`
- Platform integration adapters: `src/lib/`
- Entry points: `src/main.jsx` and `index.html`
- Build configuration: `package.json`, `package-lock.json`, and the Vite/Tailwind/PostCSS configuration files.
- Install dependencies with `npm ci` and create a production build with `npm run build`.

Generated build output and installed dependencies are intentionally excluded from Git:
- `node_modules/`
- `dist/`

The GitHub Actions workflow `.github/workflows/import-frontend-source.yml` imports the supplied source archive, installs dependencies, runs the frontend production build, removes generated directories, verifies their absence, and commits the source files.

## Current migration status

The frontend source has been imported and its production build passed in GitHub Actions on 2026-12-13. The workflow also passed the explicit cleanup checks for `frontend/node_modules` and `frontend/dist`.

**This does not mean the Whacka integrations have been replaced.** The current frontend still contains platform-dependent authentication, data, realtime, storage, audio, messaging, and payment adapters. Keep the frontend connected to its existing runtime until each Sahra replacement is implemented and tested.

See the repository-level `MIGRATION_AUDIT.md`, `PLATFORM_DEPENDENCY_MAP.md`, and `DB_SDK_ACTION_INVENTORY.md` for the migration scope and remaining work. Do not perform production cutover until account recovery, authorization, data reconciliation, wallet integrity, room behavior, voice, and end-to-end tests pass.


## Sahra authentication configuration

The login and registration screen now calls the Sahra API directly:
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me` to verify a restored session

Set the GitHub repository Actions variable `SAHRA_API_URL` to the public HTTPS base URL of the deployed Sahra backend. The Android workflow injects it as `VITE_SAHRA_API_URL` at build time. Do not put MongoDB, JWT, or owner-bootstrap secrets in this variable or in any `VITE_*` variable.

The backend still requires its own Railway (or equivalent) deployment with `MONGODB_URI`, `JWT_SECRET`, and a correct `CORS_ORIGINS` value. Until that service is deployed and `SAHRA_API_URL` is configured, the app deliberately displays a clear configuration error instead of pretending sign-in succeeded.

The rest of the app's legacy data adapter is still being migrated; successful authentication alone does not mean rooms, messages, wallet, or voice are fully independent of Whacka.
