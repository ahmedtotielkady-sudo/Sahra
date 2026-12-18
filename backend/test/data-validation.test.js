import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../src/data.js';

test('accepts ordinary application profile data', () => {
  const input = { displayName: 'Sahra user', avatar: 'avatar.webp', preferences: { sound: true } };
  assert.deepEqual(validateData(input), input);
});

test('rejects protected fields at the top level', () => {
  for (const key of ['password', 'passwordHash', 'token', 'secret', 'balance', 'coins', 'walletBalance', 'role', 'isOwner', 'isAdmin']) {
    assert.throws(() => validateData({ [key]: 'x' }), error => error.status === 400 && error.message === 'FORBIDDEN_FIELD');
  }
});

test('rejects protected fields nested in objects and arrays', () => {
  assert.throws(() => validateData({ profile: { auth: { passwordHash: 'x' } } }), /FORBIDDEN_FIELD/);
  assert.throws(() => validateData({ events: [{ walletBalance: 100 }] }), /FORBIDDEN_FIELD/);
});

test('rejects prototype-pollution property names', () => {
  const malicious = JSON.parse('{"constructor":{"prototype":{"polluted":true}}}');
  assert.throws(() => validateData(malicious), /FORBIDDEN_FIELD/);
});

test('rejects documents exceeding the 48 KiB limit', () => {
  assert.throws(() => validateData({ text: 'x'.repeat(50 * 1024) }), error => error.status === 413 && error.message === 'DOCUMENT_TOO_LARGE');
});

test('returns a detached JSON-safe copy', () => {
  const input = { nested: { value: 1 } };
  const output = validateData(input);
  output.nested.value = 2;
  assert.equal(input.nested.value, 1);
});
