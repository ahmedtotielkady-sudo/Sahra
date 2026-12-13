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
