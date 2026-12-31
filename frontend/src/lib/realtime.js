/**
 * Realtime helper — local presence (online users) for the Sahra local edition.
 * Presence is scoped to this JavaScript runtime; it is not shared across devices.
 */

// Local-only edition: cross-device presence requires a shared realtime service.
// Keep the same API so the UI remains functional without contacting Supabase.
const rooms = new Map()
const channelSyncListeners = new Map()

function localPresence(channelName, userInfo = {}) {
  const id = globalThis.crypto?.randomUUID?.() || ('presence_' + Date.now() + '_' + Math.random().toString(36).slice(2))
  const me = { ...userInfo, id, channel: channelName }
  const listeners = { onSync: new Set(), onJoin: new Set(), onLeave: new Set() }
  let left = false
  const notify = () => {
    if (left) return
    const peers = [...(rooms.get(channelName)?.values() || [])]
    channelSyncListeners.get(channelName)?.forEach((fn) => {
      try { fn(peers) } catch (e) { console.error(e) }
    })
  }
  if (!rooms.has(channelName)) rooms.set(channelName, new Map())
  rooms.get(channelName).set(id, me)
  listeners.onJoin.forEach((fn) => { try { fn(me) } catch (e) { console.error(e) } })
  notify()
  const subscribe = (kind, fn) => {
    if (left) return () => {}
    listeners[kind].add(fn)
    if (kind === 'onSync') {
      if (!channelSyncListeners.has(channelName)) channelSyncListeners.set(channelName, new Set())
      channelSyncListeners.get(channelName).add(fn)
      try { fn([...((rooms.get(channelName)?.values()) || [])]) } catch (e) { console.error(e) }
    }
    return () => {
      listeners[kind].delete(fn)
      if (kind === 'onSync') {
        const subscribers = channelSyncListeners.get(channelName)
        subscribers?.delete(fn)
        if (subscribers?.size === 0) channelSyncListeners.delete(channelName)
      }
    }
  }
  return {
    leave() {
      if (left) return
      left = true
      rooms.get(channelName)?.delete(id)
      listeners.onLeave.forEach((fn) => { try { fn(me) } catch (e) { console.error(e) } })
      const peers = [...(rooms.get(channelName)?.values() || [])]
      channelSyncListeners.get(channelName)?.forEach((fn) => {
        try { fn(peers) } catch (e) { console.error(e) }
      })
      listeners.onSync.forEach((fn) => channelSyncListeners.get(channelName)?.delete(fn))
      if (channelSyncListeners.get(channelName)?.size === 0) channelSyncListeners.delete(channelName)
      listeners.onSync.clear()
      listeners.onJoin.clear()
      listeners.onLeave.clear()
    },
    onSync: (fn) => subscribe('onSync', fn),
    onJoin: (fn) => subscribe('onJoin', fn),
    onLeave: (fn) => subscribe('onLeave', fn),
    getUsers: () => [...(rooms.get(channelName)?.values() || [])],
    async updateInfo(next) {
      if (left) return
      Object.assign(me, next || {})
      rooms.get(channelName)?.set(id, me)
      notify()
    },
  }
}

export const realtime = {
  /**
   * Join a presence channel to track online users.
   * Returns a presence object with methods to manage the connection.
   *
   * @param {string} channelName - Channel identifier (e.g. 'lobby', 'room-123')
   * @param {object} [userInfo] - Info to share with other users (e.g. { name, avatar })
   * @returns {{ leave, onSync, onJoin, onLeave, getUsers, updateInfo }}
   *
   * @example
   * const room = realtime.presence('chat-room', { name: 'Alice', avatar: url })
   * room.onSync((users) => setOnlineUsers(users))
   * room.onJoin((user) => console.log(user.name, 'joined'))
   * room.onLeave((user) => console.log(user.name, 'left'))
   * // Later: room.leave()
   */
  presence(channelName, userInfo = {}) {
    // Keep the public presence API stable for existing screens.
    // The local implementation only coordinates callers in this runtime;
    // it does not provide cross-device or cross-process presence.
    return localPresence(channelName, userInfo)
  },
}
