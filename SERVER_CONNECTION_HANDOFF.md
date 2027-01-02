# Sahra VPS Connection Handoff

Status: prepared up to the server-connection gate. No SSH session has been established and no deployment has been performed.

## Known target

- VPS label: `sahra-prod`
- OS: Ubuntu 24.04
- Public IP: `185.174.252.170`
- Intended API container binding: `127.0.0.1:3000` (not public)
- Deployment guide: [DEPLOY_VPS.md](./DEPLOY_VPS.md)

## Why work stops here

The previous SSH attempt was rejected for the root password, and the provider console session expired. Do not send passwords, private keys, MongoDB URIs, JWT secrets, or LiveKit secrets in chat. A valid SSH key must first be installed using the VPS provider's authenticated console or rescue workflow.

## Create a dedicated SSH key in Termux

Run on the Android device in Termux:

```sh
mkdir -p ~/.ssh
chmod 700 ~/.ssh
ssh-keygen -t ed25519 -a 64 -f ~/.ssh/sahra_vps_ed25519 -C "sahra-prod"
cat ~/.ssh/sahra_vps_ed25519.pub
```

Copy only the line printed by the final command (the public key). Never copy or upload the file without `.pub`.

## Install the public key on the VPS

1. Sign in to the VPS provider dashboard using its normal website login.
2. Open the `sahra-prod` VPS console or recovery/rescue access.
3. Confirm the intended SSH username with the provider image details. For a standard Ubuntu cloud image it is often `ubuntu`; root password login may be disabled.
4. Add the public key line to that user's `~/.ssh/authorized_keys`, preserving existing keys. Ensure `~/.ssh` is mode 700 and `authorized_keys` is mode 600.
5. Do not enable password SSH or expose port 3000 publicly just to make setup easier.

## Verify SSH from Termux

Use the username confirmed in the provider dashboard:

```sh
ssh -i ~/.ssh/sahra_vps_ed25519 -o IdentitiesOnly=yes USERNAME@185.174.252.170
```

After login, verify the host before any deployment:

```sh
whoami
hostname
lsb_release -a
```

## What happens after connection

Only after SSH identity and host are verified:
1. Check disk, memory, Docker/Compose availability, firewall, and current services.
2. Install or update Docker safely without disrupting existing workloads.
3. Configure backend secrets interactively on the server (never commit `.env`).
4. Confirm MongoDB connectivity and replica-set support for wallet transactions.
5. Deploy the API bound to loopback and add HTTPS reverse proxy/domain.
6. Run health, auth, wallet, room membership, messaging, and LiveKit smoke tests.
7. Keep the frontend local mode and PR #9 unmerged until all cutover tests pass.

## Current release gate

- PR #9 remains draft/open and unmerged.
- Remote generic DB adapter is not implemented; frontend `db.js` remains local-first.
- No CI run was returned for the latest branch head when checked.
- No VPS deployment or data migration has occurred.
- Do not publish the app as server-migrated yet.
