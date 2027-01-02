# Payout destination encryption

New withdrawal destination details are encrypted in MongoDB with AES-256-GCM.
The application requires a dedicated 32-byte key supplied as standard Base64 in
`PAYOUT_ENCRYPTION_KEY`. Do not commit this key, put it in source control, or
send it in chat.

## Configure the backend

Generate a key in a trusted environment:

```sh
openssl rand -base64 32
```

Set the output as the `PAYOUT_ENCRYPTION_KEY` environment variable in the
backend runtime's secret manager, then restart the backend. Do not use the
example command output as a shared/default key. The key must be backed up
securely; losing it makes encrypted payout destinations unrecoverable.

New withdrawal submissions fail closed with HTTP 503 when the key is missing
or malformed. The admin payout queue decrypts encrypted destinations only for
authenticated owner/admin users. The normal user's history endpoint excludes
destination details.

## Existing records and migration

Records written before this change are still plaintext. The decryptor supports
reading those legacy records so the admin queue can continue operating, but
this change does **not** retroactively encrypt them. Keep database access
restricted and schedule a controlled migration after configuring the key.
Before migrating, take a protected backup, run a dry-run count of legacy
records, encrypt each legacy `payoutDetails` value with the same application
helper, verify decryption, and only then update the document. Do not overwrite
an encrypted value or run migration concurrently with payout writes without
a maintenance/locking plan.

Key rotation also requires a controlled decrypt-and-re-encrypt migration of
all encrypted records. Do not replace the key directly while encrypted records
still depend on the old key.

## Operational checks

- Confirm the environment variable exists without printing its value.
- Test one non-production withdrawal and verify MongoDB stores an `enc:v1:`
  value rather than the submitted destination.
- Confirm an owner/admin can see the original destination in the admin queue.
- Confirm a regular user cannot retrieve destination details.
- Confirm a missing/invalid key rejects new withdrawal requests.
- Never log request bodies or decrypted destination details.
