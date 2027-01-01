import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomPermission, roomGrantFilter } from '../src/data.js';

const ownerId = '507f1f77bcf86cd799439011';
const memberId = '507f1f77bcf86cd799439012';
const roomRecordId = '507f1f77bcf86cd799439013';
const room = {
  _id: roomRecordId,
  collection: 'rooms',
  docId: 'room-alpha',
  ownerId,
  data: { title: 'Private room' }
};

function setup({ foundRoom = room, granted = false } = {}) {
  const calls = { roomQuery: null, grantQuery: null };
  const accessDoc = granted ? { _id: 'grant', speakerSeats: [{ userId: memberId, seat: 2 }] } : null;
  const RecordModel = {
    findOne(query) {
      calls.roomQuery = query;
      return { lean: async () => foundRoom };
    }
  };
  const RoomAccessModel = {
    findOne(query) {
      calls.grantQuery = query;
      return { lean: async () => accessDoc };
    }
  };
  return { permission: createRoomPermission({ RecordModel, RoomAccessModel }), calls };
}

test('room owner is allowed without requiring a membership grant', async () => {
  const { permission, calls } = setup();
  const result = await permission('room-alpha', ownerId);
  assert.equal(result.allowed, true);
  assert.equal(result.owner, true);
  assert.equal(calls.grantQuery, null);
});

test('explicit member grant is scoped to the exact room record generation', async () => {
  const { permission, calls } = setup({ granted: true });
  const result = await permission('room-alpha', memberId);
  assert.equal(result.allowed, true);
  assert.equal(result.owner, false);
  assert.equal(result.access.speakerSeats[0].seat, 2);
  assert.deepEqual(calls.grantQuery, {
    ...roomGrantFilter(room),
    memberIds: memberId
  });
});

test('a user without an explicit grant is denied', async () => {
  const { permission } = setup({ granted: false });
  const result = await permission('room-alpha', memberId);
  assert.equal(result.allowed, false);
  assert.equal(result.owner, false);
});

test('missing or expired room records are denied without checking grants', async () => {
  const { permission, calls } = setup({ foundRoom: null });
  const result = await permission('room-alpha', memberId);
  assert.equal(result.allowed, false);
  assert.equal(result.room, null);
  assert.equal(calls.grantQuery, null);
});
