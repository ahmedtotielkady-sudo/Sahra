import test from 'node:test';
import assert from 'node:assert/strict';
import { publicWithdrawal } from '../src/payouts.js';

test('public withdrawal history never exposes payout destination or idempotency key', () => {
  const result = publicWithdrawal({
    _id: 'withdrawal-id',
    amountMinor: 25000,
    payoutMethod: 'mobile_wallet',
    payoutDetails: '01000000000',
    idempotencyKey: 'private-retry-key',
    status: 'pending'
  });

  assert.equal(result.amountMinor, 25000);
  assert.equal(result.payoutMethod, 'mobile_wallet');
  assert.equal(result.status, 'pending');
  assert.equal('payoutDetails' in result, false);
  assert.equal('idempotencyKey' in result, false);
});

test('public withdrawal serializer supports mongoose documents', () => {
  const result = publicWithdrawal({
    toObject: () => ({
      amountMinor: 10000,
      payoutDetails: 'private-bank-account',
      idempotencyKey: 'private-key'
    })
  });

  assert.deepEqual(result, { amountMinor: 10000 });
});
