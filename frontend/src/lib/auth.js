/**
 * Sahra-owned email/password authentication.
 * Credentials are sent only to the Sahra API; passwords are never stored in the browser.
 */
import { storeGet, storeSet, storeRemove } from './_session-store.js'

const TOKEN_KEY = '__whacka_auth_token'
const USER_KEY = '__whacka_auth_user'
const API_BASE = String(import.meta.env.VITE_SAHRA_API_URL || '').replace(/\/+$/, '')
const listeners = new Set()

function readUser() {
  try { const raw = storeGet(USER_KEY); return raw ? JSON.parse(raw) : null } catch { return null }
}
function readToken() { return storeGet(TOKEN_KEY) }
function notify(user) { for (const fn of listeners) { try { fn(user) } catch (e) { console.error('[auth] listener failed', e) } } }
let currentUser = readToken() ? readUser() : null

function apiError(code, status) {
  const error = new Error(code || 'REQUEST_FAILED')
  error.code = code || 'REQUEST_FAILED'
  error.status = status || 0
  return error
}

async function request(path, body, extraHeaders = {}) {
  if (!API_BASE) throw apiError('API_NOT_CONFIGURED', 0)
  let response
  try {
    response = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    })
  } catch {
    throw apiError('NETWORK_ERROR', 0)
  }
  let payload = {}
  try { payload = await response.json() } catch { /* invalid response */ }
  if (!response.ok) throw apiError(payload.error || 'REQUEST_FAILED', response.status)
  if (!payload.token || !payload.user?.id) throw apiError('INVALID_SERVER_RESPONSE', response.status)
  storeSet(TOKEN_KEY, payload.token)
  storeSet(USER_KEY, JSON.stringify(payload.user))
  currentUser = payload.user
  notify(currentUser)
  return currentUser
}

export const auth = {
  async signIn({ email, password } = {}) {
    if (!email || !password) throw apiError('CREDENTIALS_REQUIRED', 400)
    return request('/api/auth/login', { email: email.trim().toLowerCase(), password })
  },

  async bootstrapOwner({ email, password, displayName, code } = {}) {\n    if (!email || !password || !displayName || !code) throw apiError('FIELDS_REQUIRED', 400)\n    return request('/api/auth/bootstrap-owner', { email: email.trim().toLowerCase(), password, displayName: displayName.trim() }, { 'x-owner-bootstrap-secret': code })\n  },\n\n  async signUp({ email, password, displayName } = {}) {
    if (!email || !password || !displayName) throw apiError('FIELDS_REQUIRED', 400)
    return request('/api/auth/register', {
      email: email.trim().toLowerCase(),
      password,
      displayName: displayName.trim(),
    })
  },

  signOut() {
    storeRemove(TOKEN_KEY)
    storeRemove(USER_KEY)
    currentUser = null
    notify(null)
  },

  getCurrentUser() { return currentUser },
  isAuthenticated() { return !!(currentUser && readToken()) },
  onAuthChange(callback) {
    listeners.add(callback)
    try { callback(currentUser) } catch (e) { console.error('[auth] initial listener failed', e) }
    return () => listeners.delete(callback)
  },
  isAppOwner() { return !!currentUser && currentUser.role === 'owner' },
  getToken() { return readToken() },
}

export function adoptSession(user) {
  currentUser = user || null
  if (user) storeSet(USER_KEY, JSON.stringify(user))
  else storeRemove(USER_KEY)
  notify(currentUser)
}

// Verify a restored session against Sahra when the API is configured.
// A temporary network outage does not erase a valid cached session.
if (currentUser && readToken() && API_BASE) {
  fetch(API_BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + readToken(), Accept: 'application/json' } })
    .then(async response => {
      if (response.status === 401) { auth.signOut(); return }
      if (!response.ok) return
      const payload = await response.json()
      if (payload.user?.id) {
        currentUser = payload.user
        storeSet(USER_KEY, JSON.stringify(currentUser))
        notify(currentUser)
      }
    })
    .catch(() => {})
}
