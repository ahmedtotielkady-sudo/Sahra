/**
 * Realtime helper — presence (online users) for generated apps.
 * Built on Supabase Realtime channels.
 */

// Local-only edition: cross-device presence requires a shared realtime service.
// Keep the same API so the UI remains functional without contacting Supabase.
const rooms = new Map()

function localPresence(channelName, userInfo = {}) {
  const id = globalThis.crypto?.randomUUID?.() || ('presence_' + Date.now() + '_' + Math.random().toString(36).slice(2))
  const me = { ...userInfo, id, channel: channelName }
  const listeners = { onSync: new Set(), onJoin: new Set(), onLeave: new Set() }
  let left = false
  const notify = () => {
    const peers = [...(rooms.get(channelName)?.values() || [])]
    listeners.onSync.forEach((fn) => { try { fn(peers) } catch (e) { console.error(e) } })
  }
  if (!rooms.has(channelName)) rooms.set(channelName, new Map())
  rooms.get(channelName).set(id, me)
  listeners.onJoin.forEach((fn) => { try { fn(me) } catch (e) { console.error(e) } })
  notify()
  const subscribe = (kind, fn) => {
    listeners[kind].add(fn)
    return () => listeners[kind].delete(fn)
  }
  return {
    leave() {
      if (left) return
      left = true
      rooms.get(channelName)?.delete(id)
      listeners.onLeave.forEach((fn) => { try { fn(me) } catch (e) { console.error(e) } })
      notify()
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
    // One channel per room on this page, however many components join it
    // (see _presence-share.js — a second join used to crash the page). The topic is
    // presence:<project>:<room> where the app's cell takes public channels and
    // <project>:p:<room> where it takes private ones only (cells M2b).
    // Return no-op if Supabase isn't configured: getClient() answers null and the
    // handle does nothing, as before.
    return localPresence(channelName, userInfo)
  },
}
