/**
 * Authentication helper for Sahra's local-only edition.
 * Accounts and sessions are stored in this device's local app storage;
 * they are not shared with other devices or installations.
 */

import { showAuthModal } from './auth-modal'
import { clearSupabaseToken } from './_supabase-token'
import { storeGet, storeSet, storeRemove } from './_session-store'
import { sweepExpiredSession, onSessionExpired } from './_session-expiry'
import { clearIdentityCaches } from './_identity-cache'
import { reauthRealtimeClients } from './_realtime-options'
import { noteIdentityChange } from './_identity-change'

const TOKEN_KEY = 'sahra_local_session_token'
const USER_KEY = 'sahra_local_session_user'

const listeners = new Set()
let currentUser = null

function getStoredToken() {
  return storeGet(TOKEN_KEY)
}

function getStoredUser() {
  try {
    const raw = storeGet(USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

function notifyListeners(user) {
  for (const fn of listeners) {
    try { fn(user) } catch (err) { console.error('[auth] Listener error:', err) }
  }
}

// A session whose token already expired boots signed OUT (the store is cleared
// before the user is read); one that expires mid-visit signs out on its next
// request and listeners hear null — same path as auth.signOut().
try { sweepExpiredSession() } catch {}
currentUser = getStoredUser()
if (getStoredToken() && !String(getStoredToken()).startsWith('local.')) {
  storeRemove(TOKEN_KEY)
  storeRemove(USER_KEY)
  currentUser = null
}
onSessionExpired((info) => {
  const prevId = currentUser && currentUser.id
  currentUser = null
  notifyListeners(null)
  // A seat the owner ended (SESSION_ENDED) also leaves no client caches
  // behind — the same hygiene as signOut().
  if (info && info.ended) clearIdentityCaches(prevId)
  // The realtime sockets were authenticated as the expired session — move them
  // to the guest identity the requests now go out as (L2 pass, 2026-09-27).
  void reauthRealtimeClients()
})

// Every identity change (sign-in, sign-out, team seat login, an OAuth return
// adopted in place) re-authenticates the page's realtime clients so RLS on the
// socket follows the identity the requests carry — before this a visitor who
// signed in kept missing group-visible live events until a reload, and a
// signed-out device kept receiving the previous account's stream. The live
// lists and the device's push registration follow the same change
// (_identity-change.js, P11).
function identityChanged() {
  // Local edition: no realtime authentication or remote identity hooks.
  noteIdentityChange()
}

export const auth = {
  /**
   * Legacy remote sign-in entry point; disabled in the local-only edition.
   *
   * @returns {Promise<{ id, email, displayName, avatarUrl } | null>}
   *   Resolves with user object on success, or null if dismissed.
   *
   * @example
   * const user = await auth.signIn()
   * if (user) console.log('Welcome', user.displayName)
   */
  async signIn(options = {}) {
    if (true) throw new Error('أدخل البريد وكلمة المرور لتسجيل الدخول المحلي')
    const before = currentUser
    const result = await showAuthModal(options)
    if (!result) return null

    // Signed-in sessions open the ACCOUNT sheet instead of the login form —
    // the modal reports sign-out / account-deletion back here so listeners
    // (and the app's UI) update without a reload.
    if (result.signedOut || result.accountDeleted) {
      currentUser = null
      notifyListeners(null)
      // Same hygiene as signOut(): the departing identity's client caches leave
      // the device, the sockets move to the guest identity.
      clearIdentityCaches(before && before.id)
      identityChanged()
      return null
    }

    currentUser = result.user
    notifyListeners(currentUser)
    identityChanged()
    return currentUser
  },

  /**
   * Sign out the current user. Clears stored credentials.
   * After sign-out, data operations fall back to anonymous identity.
   */
  async signInLocal(identifier, password, displayName = '', createAccount = false) {
    const rawIdentifier = String(identifier || '').trim()
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)
    const normalizePhone = value => {
      let digits = String(value || '').replace(/[\s().-]/g, '')
      if (digits.startsWith('00')) digits = '+' + digits.slice(2)
      if (digits.startsWith('01') && digits.length === 11) digits = '+20' + digits.slice(1)
      else if (digits.startsWith('20') && !digits.startsWith('+')) digits = '+' + digits
      else if (/^\d{8,15}$/.test(digits) && !digits.startsWith('+')) digits = '+' + digits
      return digits
    }
    const email = isEmail ? rawIdentifier.toLowerCase() : ''
    const phone = isEmail ? '' : normalizePhone(rawIdentifier)
    if (!email && !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('أدخل بريدًا إلكترونيًا صحيحًا أو رقم هاتف مع مفتاح الدولة')
    const cleanPassword = String(password || '')
    if (cleanPassword.length < 8) throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف')
    const key = 'sahra_local_v1:accounts'
    let accounts = []
    try { accounts = JSON.parse(localStorage.getItem(key) || '[]') } catch { accounts = [] }
    if (!Array.isArray(accounts)) accounts = []
    const isBlocked = row => !!row && (row.permanent === true || row.permanentBan === true || (!!row.bannedUntil && Date.parse(row.bannedUntil) > Date.now()))
    const phoneBansKey = 'sahra_local_v1:phone_bans'
    let phoneBans = []
    try { phoneBans = JSON.parse(localStorage.getItem(phoneBansKey) || '[]') } catch { phoneBans = [] }
    if (!Array.isArray(phoneBans)) phoneBans = []
    if (phone && phoneBans.some(row => normalizePhone(row.normalizedPhone || row.phone || '') === phone && isBlocked(row))) {
      throw new Error('رقم الهاتف محظور من دخول التطبيق على هذا الجهاز')
    }
    const digest = async (salt, value) => {
      const bytes = new TextEncoder().encode(salt + ':' + value)
      const hash = await crypto.subtle.digest('SHA-256', bytes)
      return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
    }
    let account = accounts.find(row => email ? String(row.email || '').toLowerCase() === email : normalizePhone(row.phone || '') === phone)
    if (account && account.phone && phoneBans.some(row => normalizePhone(row.normalizedPhone || row.phone || '') === normalizePhone(account.phone) && isBlocked(row))) {
      throw new Error('رقم الهاتف المرتبط بالحساب محظور من دخول التطبيق على هذا الجهاز')
    }
    if (account && isBlocked(account)) {
      const until = account.permanentBan ? 'نهائيًا' : ('حتى ' + new Date(account.bannedUntil).toLocaleString('ar-EG'))
      throw new Error('هذا الحساب محظور ' + until)
    }
    if (createAccount) {
      if (account) throw new Error(email ? 'هذا البريد مسجل بالفعل على هذا الجهاز' : 'رقم الهاتف مسجل بالفعل على هذا الجهاز')
      const salt = crypto.randomUUID()
      const role = accounts.length === 0 ? 'owner' : 'user'
      // Public account numbers start at 10000 and are never reused on this device.
      const publicIdKey = 'sahra_local_v1:next_public_id'
      const highestExistingId = accounts.reduce((max, row) => Math.max(max, Number(row.publicId) || 0), 9999)
      const storedNextId = Number(localStorage.getItem(publicIdKey)) || 10000
      const publicId = Math.max(10000, highestExistingId + 1, storedNextId)
      account = {
        id: 'usr_' + crypto.randomUUID(), publicId, ...(email ? { email } : { phone }),
        displayName: String(displayName || (email ? email.split('@')[0] : phone)).trim().slice(0, 40),
        role, active: true, createdAt: new Date().toISOString(),
        salt, passwordHash: await digest(salt, cleanPassword)
      }
      localStorage.setItem(publicIdKey, String(publicId + 1))
      accounts.push(account)
      try {
        localStorage.setItem(key, JSON.stringify(accounts))
      } catch (cause) {
        const error = new Error('مساحة التخزين على الجهاز ممتلئة. لم يتم إنشاء الحساب. احذف بعض البيانات أو الملفات ثم حاول مرة أخرى.')
        error.code = 'LOCAL_STORAGE_FULL'
        error.cause = cause
        throw error
      }
    } else {
      if (!account || account.passwordHash !== await digest(account.salt, cleanPassword)) {
        throw new Error('رقم الهاتف أو البريد أو كلمة المرور غير صحيحة')
      }
      if (account.active === false) throw new Error('هذا الحساب موقوف على هذا الجهاز')
    }
    const before = currentUser
    currentUser = { id: account.id, publicId: account.publicId || null, email: account.email || '', phone: account.phone || '', displayName: account.displayName, role: account.role || 'user', avatarUrl: '' }
    storeSet(TOKEN_KEY, 'local.' + account.id)
    storeSet(USER_KEY, JSON.stringify(currentUser))
    if (before?.id && before.id !== currentUser.id) clearIdentityCaches(before.id)
    notifyListeners(currentUser)
    identityChanged()
    return currentUser
  },

  signOut() {
    const prevId = currentUser && currentUser.id
    storeRemove(TOKEN_KEY)
    storeRemove(USER_KEY)
    clearSupabaseToken()
    currentUser = null
    notifyListeners(null)
    // Identity-scoped client caches (the read layer's last-good, useOffline's
    // read cache) are removed for the identity that just left — the next person
    // on this device can never be shown them (L2 pass, 2026-09-27).
    clearIdentityCaches(prevId)
    identityChanged()
  },

  /**
   * Get the currently signed-in user, or null.
   * Returns cached data — no network request.
   *
   * @returns {{ id, email, displayName, avatarUrl } | null}
   */
  getCurrentUser() {
    return currentUser
  },

  /**
   * Check if a user is currently signed in.
   * @returns {boolean}
   */
  isAuthenticated() {
    return currentUser !== null && !!getStoredToken()
  },

  /**
   * Subscribe to auth state changes. Fires immediately with the
   * current state, then again on every sign-in or sign-out.
   *
   * @param {function} callback - Called with user object or null
   * @returns {function} unsubscribe
   *
   * @example
   * const unsub = auth.onAuthChange((user) => {
   *   if (user) console.log('Signed in:', user.email)
   *   else console.log('Signed out')
   * })
   */
  onAuthChange(callback) {
    listeners.add(callback)
    try { callback(currentUser) } catch (err) {
      console.error('[auth] onAuthChange initial callback error:', err)
    }
    return () => listeners.delete(callback)
  },

  /**
   * Is the signed-in user the BUILDER/owner of this app? True only for the person
   * who created the app in Whacka. The builder is automatically the highest-privilege
   * admin of the app's shared data + every group (server-enforced). Use this to gate
   * admin/manager-only UI — it is a UX hint, NOT a security boundary (the server
   * enforces the real privilege independently).
   *
   * @returns {boolean}
   * @example if (auth.isAppOwner()) showManagerControls()
   */
  isAppOwner() {
    return !!currentUser && currentUser.role === 'owner'
  },

  /**
   * Get the current auth token (for custom API calls).
   * @returns {string | null}
   */
  getToken() {
    return getStoredToken()
  },
}

/**
 * Adopt a session supplied by another local module. The caller is responsible
 * for persisting any required local session values before calling this helper.
 *
 * @param {{ id, email, displayName, avatarUrl } | null} user
 */
export function adoptSession(user) {
  currentUser = user
  notifyListeners(currentUser)
  identityChanged()
}
