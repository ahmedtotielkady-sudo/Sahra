/**
 * Sahra server-backed authentication.
 * Only the short-lived bearer session and a display cache are stored locally;
 * account identity, password verification and authorization live on the API.
 */
import { clearSupabaseToken } from './_supabase-token.js'
import { storeGet, storeSet, storeRemove } from './_session-store.js'
import { clearIdentityCaches } from './_identity-cache.js'
import { noteIdentityChange } from './_identity-change.js'

const API_BASE = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')
const TOKEN_KEY = 'sahra_server_session_token'
const USER_KEY = 'sahra_server_session_user'
const listeners = new Set()
let currentUser = null

const getStoredToken = () => storeGet(TOKEN_KEY)
function getStoredUser() {
  try { const value = storeGet(USER_KEY); return value ? JSON.parse(value) : null } catch { return null }
}
function notify(user) {
  for (const fn of listeners) { try { fn(user) } catch (error) { console.error('[auth] listener failed', error) } }
}
function setSession(token, user) {
  const previous = currentUser
  storeSet(TOKEN_KEY, token)
  storeSet(USER_KEY, JSON.stringify(user))
  currentUser = user
  if (previous?.id && previous.id !== user?.id) clearIdentityCaches(previous.id)
  notify(currentUser)
  noteIdentityChange()
}
async function request(path, body) {
  if (!API_BASE) throw new Error('عنوان السيرفر غير مضبوط. يلزم ضبط VITE_API_BASE في إعدادات البناء.')
  let response
  try {
    response = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('تعذر الاتصال بسيرفر سهرة. تحقق من اتصال الإنترنت وحالة السيرفر.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const messages = {
      INVALID_CREDENTIALS: 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
      EMAIL_IN_USE: 'هذا البريد الإلكتروني مسجل بالفعل',
      VALIDATION_ERROR: 'راجع البريد الإلكتروني وكلمة المرور. كلمة المرور يجب أن تكون 10 أحرف على الأقل.',
      UNAUTHORIZED: 'انتهت الجلسة. سجل الدخول مرة أخرى.',
    }
    throw new Error(messages[data.error] || data.message || 'تعذر إتمام تسجيل الدخول')
  }
  if (!data.token || !data.user?.id) throw new Error('استجابة تسجيل الدخول من السيرفر غير مكتملة')
  return data
}

export const auth = {
  async signIn() {
    const { showAuthModal } = await import('./auth-modal.js')
    const result = await showAuthModal()
    if (result?.signedOut || result?.accountDeleted) { this.signOut(); return null }
    return currentUser
  },
  async signInLocal(identifier, password, displayName = '', createAccount = false) {
    const email = String(identifier || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('تسجيل الدخول عبر السيرفر متاح بالبريد الإلكتروني حاليًا. أدخل بريدًا إلكترونيًا صحيحًا.')
    }
    if (String(password || '').length < 10) throw new Error('كلمة المرور يجب ألا تقل عن 10 أحرف')
    const data = await request(createAccount ? '/api/auth/signup' : '/api/auth/signin', {
      email, password: String(password), ...(createAccount ? { displayName: String(displayName || '').trim() } : {}),
    })
    setSession(data.token, data.user)
    return currentUser
  },
  signOut() {
    const previousId = currentUser?.id
    storeRemove(TOKEN_KEY)
    storeRemove(USER_KEY)
    clearSupabaseToken()
    currentUser = null
    if (previousId) clearIdentityCaches(previousId)
    notify(null)
    noteIdentityChange()
  },
  getCurrentUser() { return currentUser },
  isAuthenticated() { return !!currentUser && !!getStoredToken() },
  onAuthChange(callback) {
    listeners.add(callback)
    try { callback(currentUser) } catch (error) { console.error('[auth] initial listener failed', error) }
    return () => listeners.delete(callback)
  },
  isAppOwner() { return currentUser?.role === 'owner' },
  getToken() { return getStoredToken() },
}

export function adoptSession(user) {
  currentUser = user || null
  notify(currentUser)
  noteIdentityChange()
}

// Restore the cached identity only when a server-issued token is present.
// API authorization remains authoritative and validates the token on each request.
currentUser = getStoredToken() ? getStoredUser() : null
