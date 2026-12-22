import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from '../src/data.js';

test('validateData returns a detached JSON-safe copy', () => {
  const input = { title: 'Room', settings: { locked: false }, tags: ['voice', 'live'] };
  const output = validateData(input);
  assert.deepEqual(output, input);
  assert.notEqual(output, input);
  assert.notEqual(output.settings, input.settings);
});

test('validateData rejects protected fields at the top level', () => {
  for (const key of ['password', 'passwordHash', 'token', 'secret', 'balance', 'coins', 'walletBalance', 'role', 'isOwner', 'isAdmin']) {
    assert.throws(() => validateData({ [key]: 'attempt' }), error => error.message === 'FORBIDDEN_FIELD' && error.status === 400);
  }
});

test('validateData rejects protected fields nested inside objects and arrays', () => {
  assert.throws(
    () => validateData({ profile: { preferences: [{ coins: 999 }] } }),
    error => error.message === 'FORBIDDEN_FIELD' && error.status === 400
  );
});

test('validateData rejects documents larger than the configured limit', () => {
  assert.throws(
    () => validateData({ description: 'x'.repeat(50 * 1024) }),
    error => error.message === 'DOCUMENT_TOO_LARGE' && error.status === 413
  );
});

test('validateData does not silently accept non-JSON values', () => {
  assert.throws(() => validateData({ value: undefined }));
});
