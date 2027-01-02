import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGiftSplit } from '../src/gift-accounting.js';

test('gift split accepts an explicit allocation totaling 100 percent', () => {
  assert.deepEqual(
    validateGiftSplit({
      hostBps: 7000,
      agencyBps: 2000,
      platformBps: 1000,
      effectiveAt: '2027-01-02T00:00:00.000Z'
    }),
    {
      hostBps: 7000,
      agencyBps: 2000,
      platformBps: 1000,
      effectiveAt: '2027-01-02T00:00:00.000Z'
    }
  );
});

test('gift split rejects allocations that do not total 100 percent', () => {
  assert.throws(() => validateGiftSplit({
    hostBps: 6000, agencyBps: 2000, platformBps: 1000,
    effectiveAt: '2027-01-02T00:00:00.000Z'
  }));
});

test('gift split rejects fractional basis points and unknown fields', () => {
  assert.throws(() => validateGiftSplit({
    hostBps: 6000.5, agencyBps: 2000, platformBps: 1999.5,
    effectiveAt: '2027-01-02T00:00:00.000Z'
  }));
  assert.throws(() => validateGiftSplit({
    hostBps: 6000, agencyBps: 2000, platformBps: 2000,
    effectiveAt: '2027-01-02T00:00:00.000Z', enabled: true
  }));
});
