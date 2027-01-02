# Gift split configuration

The owner-only API stores an append-only, effective-dated allocation for gift
accounting. It does not send gifts, debit coin wallets, or credit payable
balances. Those operations must be implemented together in a separate
idempotent MongoDB transaction before this configuration is used for payouts.

## Units

The three fields are integer basis points: 100 basis points = 1 percent.
Every published configuration must satisfy:

`hostBps + agencyBps + platformBps === 10000`

No configuration is seeded on startup. Until the owner publishes one whose
`effectiveAt` is reached, the active split is absent and gift accounting must
remain disabled.

## API

All endpoints require a valid bearer token and the current database role
`owner`. Admin role alone is not sufficient.

- `GET /api/admin/gift-splits` returns `enabled`, the active configuration,
  and future scheduled configurations.
- `POST /api/admin/gift-splits` publishes a new immutable version.

Example request (illustrative only; these percentages are not project defaults):

```json
{
  "hostBps": 7000,
  "agencyBps": 2000,
  "platformBps": 1000,
  "effectiveAt": "2027-02-01T00:00:00.000Z"
}
```

The API rejects fractional values, unknown fields, and allocations that do not
sum to 10,000 basis points.

## Not yet implemented

- Gift catalog lookup and trusted server-side coin price.
- Room membership/host verification at gift-send time.
- Atomic coin debit, gift event, split snapshot, and separate host/agency/
  platform accounting entries.
- Conversion of approved EGP payable earnings from trusted accounting events.
- Frontend owner controls and server-mode gift sending.

Do not treat the example allocation as an approved business decision.
