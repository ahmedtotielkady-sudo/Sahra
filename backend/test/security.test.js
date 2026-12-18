import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesBootstrapSecret } from '../src/security.js';

test('accepts an exact owner bootstrap secret', () => {
  assert.equal(matchesBootstrapSecret('a-long-random-secret', 'a-long-random-secret'), true);
});

test('rejects an incorrect secret', () => {
  assert.equal(matchesBootstrapSecret('a-long-random-secret', 'a-long-random-secreu'), false);
});

test('rejects missing, non-string, and different-length values safely', () => {
  assert.equal(matchesBootstrapSecret(undefined, 'secret'), false);
  assert.equal(matchesBootstrapSecret('secret', undefined), false);
  assert.equal(matchesBootstrapSecret(123, '123'), false);
  assert.equal(matchesBootstrapSecret('short', 'a much longer secret'), false);
});
