import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeen, pickMissed } from '../../frontend/src/lib/_messaging-catchup.js';

test('catch-up includes unseen messages sharing the newest known timestamp', () => {
  const seen = createSeen();
  seen.add('already-seen');
  const timestamp = '2027-01-02T12:00:00.000Z';
  const messages = [
    { id: 'already-seen', createdAt: timestamp },
    { id: 'same-time-new', createdAt: timestamp },
    { id: 'later', createdAt: '2027-01-02T12:00:01.000Z' }
  ];
  assert.deepEqual(
    pickMissed(messages, { since: timestamp, seen: [seen] }).map(message => message.id),
    ['same-time-new', 'later']
  );
});

test('catch-up still excludes messages strictly older than the boundary', () => {
  const messages = [
    { id: 'older', createdAt: '2027-01-02T11:59:59.999Z' },
    { id: 'boundary', createdAt: '2027-01-02T12:00:00.000Z' }
  ];
  assert.deepEqual(
    pickMissed(messages, { since: '2027-01-02T12:00:00.000Z', seen: [createSeen()] }).map(message => message.id),
    ['boundary']
  );
});
