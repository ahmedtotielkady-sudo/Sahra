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



test('notExpiredFilter includes permanent records and excludes expired records', async () => {
  const { notExpiredFilter } = await import('../src/data.js');
  const now = new Date('2026-12-22T12:00:00.000Z');
  const filter = notExpiredFilter(now);
  assert.deepEqual(filter, {
    $or: [
      { expiresAt: null },
      { expiresAt: { $exists: false } },
      { expiresAt: { $gt: now } }
    ]
  });
  const matches = value => filter.$or.some(condition => {
    if (Object.hasOwn(condition, 'expiresAt') && condition.expiresAt === null) return value === null;
    if (condition.expiresAt?.$exists === false) return value === undefined;
    if (condition.expiresAt?.$gt) return value instanceof Date && value > condition.expiresAt.$gt;
    return false;
  });
  assert.equal(matches(null), true);
  assert.equal(matches(undefined), true);
  assert.equal(matches(new Date('2026-12-22T12:00:01.000Z')), true);
  assert.equal(matches(new Date('2026-12-22T11:59:59.000Z')), false);
  assert.equal(matches(now), false);
});


test('room grant filter binds membership to the exact room record generation', async () => {
  const { roomGrantFilter } = await import('../src/data.js');
  const roomRecordId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  assert.deepEqual(roomGrantFilter({ docId: 'room-1', ownerId, _id: roomRecordId }), {
    roomId: 'room-1', ownerId, roomRecordId
  });
  const previousGeneration = '507f1f77bcf86cd799439013';
  assert.notDeepEqual(
    roomGrantFilter({ docId: 'room-1', ownerId, _id: roomRecordId }),
    { roomId: 'room-1', ownerId, roomRecordId: previousGeneration }
  );
});
