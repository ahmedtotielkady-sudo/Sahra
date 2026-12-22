# Sahra GitHub-to-VPS deployment plan

## Current state

- The current GitHub Actions workflow runs backend checks and a frontend LiveKit syntax/import check.
- It does **not** deploy to the VPS.
- The deployment target is the Mرفقي VPS `sahra-prod` at `185.174.252.170`.
- The API Compose service binds to `127.0.0.1:3000`; keep it private behind HTTPS reverse proxy.
- The frontend data layer is still local-first. Do not switch production users to the server until the API adapter covers the full app data contract and migration is tested.

## Intended pipeline

1. Pull requests run validation only.
2. Merge to `main` runs the same validation.
3. Only after the release gates below pass, a protected production deploy job may run from `main`.
4. The deploy job transfers the reviewed source to a dedicated directory (for example `/opt/sahra`) over SSH, preserves the server-only `backend/.env`, builds the API image, recreates only the `sahra-api` service, and checks `http://127.0.0.1:3000/api/health`.
5. A failed health check fails the deployment. Keep the previous image available for rollback; do not prune images automatically.

## GitHub Actions secrets required

Create these as repository Actions secrets only after SSH access is verified:

- `SAHRA_VPS_HOST`: VPS IP or deployment hostname.
- `SAHRA_VPS_USER`: confirmed SSH username (do not assume `root` or `ubuntu`).
- `SAHRA_VPS_SSH_KEY`: private deployment key dedicated to GitHub Actions; never use or upload a personal private key.
- `SAHRA_VPS_KNOWN_HOSTS`: verified SSH host-key line(s), obtained by checking the fingerprint through the provider console.

Do not put `MONGODB_URI`, `JWT_SECRET`, `OWNER_BOOTSTRAP_SECRET`, or LiveKit credentials in the workflow or frontend. Keep runtime secrets in the server-side `backend/.env` with restrictive permissions.

## Release gates before enabling production deploy

- [ ] SSH login to the VPS verified and host fingerprint checked.
- [ ] Dedicated GitHub Actions deploy key installed and restricted to the deployment account.
- [ ] Docker Engine and Compose plugin installed and checked.
- [ ] Domain and HTTPS reverse proxy configured; API port 3000 remains loopback-only.
- [ ] MongoDB connection verified; replica-set support confirmed for transactional wallet operations.
- [ ] Full frontend data adapter implemented; local-only branches are not bypassed.
- [ ] Authentication, account isolation, room permissions, messaging, wallet ledger/idempotency, and LiveKit integration tests pass.
- [ ] Backup and rollback procedure tested.
- [ ] Production deployment protected by GitHub Environment approval.

## Safety rule

Do not deploy the current draft branch or enable automatic production deployment from it. PR #9 must remain unmerged until the migration and release gates are complete. A successful API health endpoint alone does not mean the full app is production-ready.
