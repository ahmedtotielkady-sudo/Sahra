import test from 'node:test';
import assert from 'node:assert/strict';
import { validateData, roomMessageSchema } from '../src/data.js';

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


test('room permission denies missing rooms and does not query membership', async () => {
  const { createRoomPermission } = await import('../src/data.js');
  let membershipLookups = 0;
  const permission = createRoomPermission({
    RecordModel: { findOne: () => ({ lean: async () => null }) },
    RoomAccessModel: { exists: async () => { membershipLookups++; return true; } }
  });
  assert.deepEqual(await permission('missing', '507f1f77bcf86cd799439012'), {
    allowed: false, room: null, owner: false
  });
  assert.equal(membershipLookups, 0);
});

test('room owner is authorized directly without a membership grant', async () => {
  const { createRoomPermission } = await import('../src/data.js');
  let membershipLookups = 0;
  const room = { _id: '507f1f77bcf86cd799439011', docId: 'room-1', ownerId: '507f1f77bcf86cd799439012' };
  const permission = createRoomPermission({
    RecordModel: { findOne: () => ({ lean: async () => room }) },
    RoomAccessModel: { findOne: () => ({ lean: async () => { membershipLookups++; return null; } }) }
  });
  assert.deepEqual(await permission('room-1', room.ownerId), { allowed: true, room, owner: true });
  assert.equal(membershipLookups, 0);
});

test('room member lookup is constrained to the current room generation', async () => {
  const { createRoomPermission } = await import('../src/data.js');
  const room = { _id: '507f1f77bcf86cd799439011', docId: 'room-1', ownerId: '507f1f77bcf86cd799439012' };
  let observedFilter;
  const permission = createRoomPermission({
    RecordModel: { findOne: () => ({ lean: async () => room }) },
    RoomAccessModel: { findOne: filter => ({ lean: async () => { observedFilter = filter; return null; } }) }
  });
  const result = await permission('room-1', '507f1f77bcf86cd799439013');
  assert.equal(result.allowed, false);
  assert.deepEqual(observedFilter, {
    roomId: 'room-1', ownerId: room.ownerId, roomRecordId: room._id,
    memberIds: '507f1f77bcf86cd799439013'
  });
});


test('production room permission handler is exported for LiveKit route wiring', async () => {
  const { roomPermission } = await import('../src/data.js');
  assert.equal(typeof roomPermission, 'function');
});


test('room message schema accepts bounded text messages and rejects extra fields', () => {
  assert.equal(roomMessageSchema.safeParse({ kind: 'text', text: 'مرحبا' }).success, true);
  assert.equal(roomMessageSchema.safeParse({ kind: 'text', text: 'x'.repeat(2001) }).success, false);
  assert.equal(roomMessageSchema.safeParse({ kind: 'text', text: 'مرحبا', userId: 'forged' }).success, false);
});

test('room message schema requires a valid URL for voice messages', () => {
  assert.equal(roomMessageSchema.safeParse({ kind: 'voice', text: '🎙️ رسالة صوتية', audioUrl: 'https://media.example.test/voice.ogg' }).success, true);
  assert.equal(roomMessageSchema.safeParse({ kind: 'voice', text: '🎙️ رسالة صوتية' }).success, false);
  assert.equal(roomMessageSchema.safeParse({ kind: 'voice', text: '🎙️ رسالة صوتية', audioUrl: 'javascript:alert(1)' }).success, false);
});
