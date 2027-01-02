import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptPayoutDetails,
  decryptPayoutDetails
} from '../src/payouts.js';

const key = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8');

test('payout destination is encrypted and round-trips with AES-256-GCM', () => {
  const plain = '01012345678 - wallet';
  const encrypted = encryptPayoutDetails(plain, key);
  assert.notEqual(encrypted, plain);
  assert.match(encrypted, /^enc:v1:/);
  assert.equal(decryptPayoutDetails(encrypted, key), plain);
});

test('payout ciphertext authentication rejects tampering', () => {
  const encrypted = encryptPayoutDetails('private destination', key);
  const parts = encrypted.split(':');
  parts[3] = Buffer.from('tampered').toString('base64url');
  assert.throws(() => decryptPayoutDetails(parts.join(':'), key));
});

test('legacy plaintext payout records remain readable for migration compatibility', () => {
  assert.equal(decryptPayoutDetails('legacy-wallet-number', key), 'legacy-wallet-number');
});
