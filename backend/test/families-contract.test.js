import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidFamilyId } from '../src/families.js';

test('accepts a valid 24-character MongoDB ObjectId family identifier', () => {
  assert.equal(isValidFamilyId('507f1f77bcf86cd799439011'), true);
});

test('rejects malformed, short, long, and non-hex family identifiers', () => {
  for (const value of ['', 'abc', '507f1f77bcf86cd79943901z', '507f1f77bcf86cd79943901100', null, undefined]) {
    assert.equal(isValidFamilyId(value), false);
  }
});

test('accepts uppercase hexadecimal ObjectId characters', () => {
  assert.equal(isValidFamilyId('507F1F77BCF86CD799439011'), true);
});
