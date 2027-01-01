// Regression tests for the fully local Sahra data adapter.
import test from 'node:test'
import assert from 'node:assert/strict'

const memory = new Map()
globalThis.localStorage = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null },
  setItem(key, value) { memory.set(key, String(value)); this[key] = String(value) },
  removeItem(key) { memory.delete(key); delete this[key] },
  clear() { for (const key of [...memory.keys()]) this.removeItem(key) },
}
const { localApiCall, clearLocalData, subscribeLocal } = await import('./local-store.js')

test.beforeEach(() => {
  localStorage.clear()
})

test('batch works without a top-level collection', async () => {
  const result = await localApiCall('batch', {
    operations: [
      { action: 'insert', collection: 'users', data: { displayName: 'Mona' } },
      { action: 'select', collection: 'users' },
    ],
  })
  assert.equal(result.results.length, 2)
  assert.equal(result.results[0].ok, true)
  assert.equal(result.results[1].result.length, 1)
  assert.equal(result.results[1].result[0].displayName, 'Mona')
})

test('search applies text matching before limit and offset', async () => {
  await localApiCall('insert', { collection: 'users', data: { displayName: 'Other user' } })
  await localApiCall('insert', { collection: 'users', data: { displayName: 'Mona Match' } })
  await localApiCall('insert', { collection: 'users', data: { displayName: 'Mona Match Two' } })

  const first = await localApiCall('search', {
    collection: 'users', query: 'mona match', limit: 1, order: 'displayName',
  })
  assert.equal(first.length, 1)
  assert.equal(first[0].displayName, 'Mona Match')

  const second = await localApiCall('search', {
    collection: 'users', query: 'mona match', limit: 1, offset: 1, order: 'displayName',
  })
  assert.equal(second.length, 1)
  assert.equal(second[0].displayName, 'Mona Match Two')
})

test('search combines structured filters with text matching', async () => {
  await localApiCall('insert', { collection: 'users', data: { displayName: 'Mona Match', active: true } })
  await localApiCall('insert', { collection: 'users', data: { displayName: 'Mona Match', active: false } })
  const rows = await localApiCall('search', {
    collection: 'users', query: 'mona', filters: { active: true },
  })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].active, true)
})

test('clearLocalData removes only Sahra local collections', async () => {
  localStorage.setItem('sahra_local_v1:users', '[]')
  localStorage.setItem('unrelated_key', 'keep')
  clearLocalData()
  assert.equal(localStorage.getItem('sahra_local_v1:users'), null)
  assert.equal(localStorage.getItem('unrelated_key'), 'keep')
})

test('storage quota failures return a clear local storage error', async () => {
  const originalSetItem = localStorage.setItem
  localStorage.setItem = () => { throw new Error('QuotaExceededError') }
  try {
    await assert.rejects(
      localApiCall('insert', { collection: 'profiles', data: { displayName: 'Mona' } }),
      error => error.code === 'LOCAL_STORAGE_FULL' && error.message.includes('مساحة التخزين')
    )
  } finally {
    localStorage.setItem = originalSetItem
  }
})

test('uncapped wallet ledger reads retain entries older than the newest 250', async () => {
  for (let i = 1; i <= 320; i++) {
    await localApiCall('insert', {
      collection: 'wallet',
      data: { userId: 'user-1', amount: i % 2 ? 10 : -2, createdAt: new Date(2026, 0, i).toISOString() },
    })
  }
  const rows = await localApiCall('select', {
    collection: 'wallet', filters: { userId: 'user-1' }, order: '-createdAt', limit: null,
  })
  assert.equal(rows.length, 320)
  assert.equal(rows.reduce((sum, row) => sum + Number(row.amount || 0), 0), 1280)
})


test('local subscriptions receive insert, update, and delete events for their collection', async () => {
  const events = []
  const unsubscribe = subscribeLocal('messages', event => events.push(event))
  try {
    const row = await localApiCall('insert', {
      collection: 'messages',
      data: { body: 'hello' },
    })
    await localApiCall('update', {
      collection: 'messages',
      id: row.id,
      data: { body: 'edited' },
    })
    await localApiCall('delete', {
      collection: 'messages',
      id: row.id,
    })

    assert.deepEqual(events.map(event => event.type), ['INSERT', 'UPDATE', 'DELETE'])
    assert.equal(events[0].data.body, 'hello')
    assert.equal(events[1].data.body, 'edited')
    assert.equal(events[2].id, row.id)
  } finally {
    unsubscribe()
  }
})

test('local subscriptions do not receive events from other collections', async () => {
  const events = []
  const unsubscribe = subscribeLocal('messages', event => events.push(event))
  try {
    await localApiCall('insert', {
      collection: 'notifications',
      data: { body: 'not a message' },
    })
    assert.equal(events.length, 0)
  } finally {
    unsubscribe()
  }
})

test('unsubscribed local listeners stop receiving events', async () => {
  const events = []
  const unsubscribe = subscribeLocal('messages', event => events.push(event))
  unsubscribe()
  await localApiCall('insert', {
    collection: 'messages',
    data: { body: 'after unsubscribe' },
  })
  assert.equal(events.length, 0)
})

test('a user can create only one room', async () => {
  const first = await localApiCall('insertShared', {
    collection: 'rooms',
    data: { name: 'First room', hostId: 'user-1', isActive: true },
  })
  assert.equal(first.hostId, 'user-1')

  await assert.rejects(
    localApiCall('insertShared', {
      collection: 'rooms',
      data: { name: 'Second room', hostId: 'user-1', isActive: true },
    }),
    error => error.code === 'ROOM_LIMIT_REACHED' && error.message.includes('غرفة واحدة فقط')
  )

  const rooms = await localApiCall('selectShared', { collection: 'rooms' })
  assert.equal(rooms.length, 1)
  assert.equal(rooms[0].id, first.id)
})

test('different users can each create one room', async () => {
  await localApiCall('insertShared', {
    collection: 'rooms',
    data: { name: 'User one room', hostId: 'user-1' },
  })
  await localApiCall('insertShared', {
    collection: 'rooms',
    data: { name: 'User two room', hostId: 'user-2' },
  })

  const rooms = await localApiCall('selectShared', { collection: 'rooms' })
  assert.equal(rooms.length, 2)
  assert.deepEqual(rooms.map(room => room.hostId).sort(), ['user-1', 'user-2'])
})

test('inactive room still counts toward the one-room-per-user limit', async () => {
  await localApiCall('insertShared', {
    collection: 'rooms',
    data: { name: 'Closed room', hostId: 'user-1', isActive: false },
  })

  await assert.rejects(
    localApiCall('insertShared', {
      collection: 'rooms',
      data: { name: 'Replacement room', hostId: 'user-1', isActive: true },
    }),
    error => error.code === 'ROOM_LIMIT_REACHED'
  )
})
