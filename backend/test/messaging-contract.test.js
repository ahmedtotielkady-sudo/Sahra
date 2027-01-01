import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroupSchema, sendSchema, messageView, channelView } from '../src/messaging.js';

const userA = '507f1f77bcf86cd799439011';
const userB = '507f1f77bcf86cd799439012';
const channelId = '507f1f77bcf86cd799439013';

test('createGroupSchema trims names and applies the member limit', () => {
  const parsed = createGroupSchema.parse({ name: '  Sahra family  ', members: [userB] });
  assert.equal(parsed.name, 'Sahra family');
  assert.deepEqual(parsed.members, [userB]);
});

test('createGroupSchema rejects invalid IDs, unknown fields, and oversized groups', () => {
  assert.throws(() => createGroupSchema.parse({ name: 'Group', members: ['not-an-id'] }));
  assert.throws(() => createGroupSchema.parse({ name: 'Group', extra: true }));
  assert.throws(() => createGroupSchema.parse({ name: 'Group', members: Array(100).fill(userB) }));
});

test('sendSchema accepts the frontend text-message contract', () => {
  const parsed = sendSchema.parse({
    channelId,
    content: 'Hello Sahra',
    type: 'text',
    metadata: {}
  });
  assert.equal(parsed.channelId, channelId);
  assert.equal(parsed.content, 'Hello Sahra');
  assert.equal(parsed.type, 'text');
});

test('sendSchema rejects empty text and oversized metadata', () => {
  assert.throws(() => sendSchema.parse({ channelId, content: '   ', type: 'text' }));
  assert.throws(() => sendSchema.parse({
    channelId,
    content: 'file',
    type: 'file',
    metadata: { payload: 'x'.repeat(17 * 1024) }
  }));
});

test('sendSchema rejects unknown actions fields and malformed channel IDs', () => {
  assert.throws(() => sendSchema.parse({ channelId: 'bad', content: 'x', unexpected: true }));
});

test('messageView returns the frontend message field names', () => {
  const createdAt = new Date('2027-01-02T12:00:00.000Z');
  const view = messageView({
    _id: channelId,
    channelId,
    senderId: userA,
    senderName: 'Sahra user',
    content: 'Hello',
    type: 'text',
    metadata: {},
    createdAt
  });
  assert.deepEqual(view, {
    id: channelId,
    channelId,
    senderId: userA,
    senderName: 'Sahra user',
    content: 'Hello',
    type: 'text',
    metadata: {},
    createdAt
  });
});

test('channelView returns participant and read-state fields without leaking a model document', () => {
  const createdAt = new Date('2027-01-02T12:00:00.000Z');
  const view = channelView({
    _id: channelId,
    type: 'direct',
    participants: [userA, userB],
    name: 'Sahra user',
    createdBy: userA,
    hiddenBy: [],
    readAtByUser: {},
    lastMessage: null,
    createdAt,
    updatedAt: createdAt
  }, userA, { id: userB, displayName: 'Other user', avatarUrl: '' }, 2);

  assert.equal(view.id, channelId);
  assert.deepEqual(view.participants, [userA, userB]);
  assert.equal(view.otherUser.id, userB);
  assert.equal(view.unreadCount, 2);
  assert.equal(Object.hasOwn(view, '_id'), false);
});
