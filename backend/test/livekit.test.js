import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomToken } from '../src/livekit.js';

function decodePayload(token) {
  const part = token.split('.')[1];
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

test('LiveKit room token is scoped to the requested Sahra room and user', async () => {
  const now = Math.floor(Date.now() / 1000);
  const token = await createRoomToken({
    roomId: 'room-123',
    userId: 'user-456',
    apiKey: 'sahra-test-key',
    apiSecret: 'test-secret-that-is-long-enough-for-hmac-signing'
  });
  const claims = decodePayload(token);
  assert.equal(claims.iss, 'sahra-test-key');
  assert.equal(claims.sub, 'user-456');
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.room, 'sahra-room-123');
  assert.equal(claims.video.canPublish, true);
  assert.equal(claims.video.canSubscribe, true);
  assert.ok(claims.exp <= now + 3605, 'token expiry must be no more than one hour ahead (with clock tolerance)');
  assert.ok(claims.exp > now, 'token must not already be expired');
});

test('LiveKit tokens for different users have distinct identities', async () => {
  const common = { roomId: 'room-123', apiKey: 'sahra-test-key', apiSecret: 'test-secret-that-is-long-enough-for-hmac-signing' };
  const first = decodePayload(await createRoomToken({ ...common, userId: 'user-a' }));
  const second = decodePayload(await createRoomToken({ ...common, userId: 'user-b' }));
  assert.notEqual(first.sub, second.sub);
});
