# Sahra platform dependency map

This file maps the runtime dependencies found in the exported frontend. It is not a claim that these services have already been replaced.

## Direct app dependencies

| App area | Current module(s) | Migration requirement |
|---|---|---|
| Login / registration / owner | `src/lib/auth.js`, `auth-modal.js`, `team.js` | Sahra-owned authentication, password reset, role claims, owner bootstrap |
| Profiles / rooms / wallet / gifts / settings | `src/lib/db.js` via `src/hooks/useApp.js` and pages | Compatible CRUD API with server-side access rules |
| Live room updates | `src/lib/realtime.js`, `db.js`, Supabase token helpers | Sahra-authorized realtime transport |
| Images and uploads | `src/lib/storage.js`, `files.js`, `download.js` | Object storage and signed URLs; rewrite imported URLs |
| Voice / audio | `src/lib/audio.js` | New upload/playback endpoints and verify any voice provider separately |
| Chat | `src/lib/messaging.js`, `social.js` | Authenticated messaging API and realtime delivery |
| Wallet / checkout | `src/lib/payments.js` | New payment provider integration; reconcile historical transactions |
| Push notifications | `src/lib/push.js` | Sahra-owned VAPID configuration and subscription endpoints |
| Team / admin login | `src/lib/team.js`, `TeamLogin.jsx`, `TeamAdmin.jsx` | Replace platform team identities and invite flow |
| Other platform services | `ai.js`, `email.js`, `triggers.js`, `schedule.js`, `knowledge.js`, `http.js`, `spreadsheet.js`, `licenses.js`, `ads.js`, `whatsapp.js` | Retain only features actually used; otherwise remove imports and UI entry points |

## Platform route families observed

The exported client calls platform route families for:
- `/api/auth/*` and `/api/auth/guest-token`
- `/api/app/{projectId}/data`
- `/api/app/{projectId}/session`
- `/api/app/{projectId}/storage/*`, `files`, `file-token`, `audio/*`
- `/api/app/{projectId}/messaging`, `social`, `team`
- `/api/app/{projectId}/payments/*`, `push/*`
- `/api/app/{projectId}/triggers*`, `http/*`, `ai`, `email`, `schedule*`, `knowledge/*`
- `/api/app/{projectId}/gate/*`, `visitor-check`, `client-error`, `badge`

## Important import and URL findings

- The supplied data export contains 47 records across 8 collections.
- The export contains 27 stored files (about 5.7 MiB in the extracted files directory), including image assets and one WebM audio recording.
- At least one profile avatar URL points to the old platform storage host. All old-host references in records and files/index.csv must be converted to Sahra object keys during migration.
- The users export lists two registered accounts, both recorded as platform-account sign-ins. It does not include passwords.
- The team export has no team login rows. The owner profile is represented in profiles data, not in team.csv.

## Suggested hosting target

Use a Sahra-owned Node backend on Railway and MongoDB Atlas for persistence, with object storage and a realtime transport configured separately. This matches the existing project direction but still requires deployment credentials and explicit environment setup. Do not put MongoDB credentials, JWT signing keys, storage secrets, or payment secrets in frontend `VITE_*` variables.

## Release gate

No branding-only cleanup is acceptable as a substitute for this migration. Do not ship a build that still calls platform auth/data/storage/realtime endpoints. The frontend should be switched only after the new backend passes authentication, authorization, CRUD, realtime, upload, wallet-integrity, and migration-count tests.
