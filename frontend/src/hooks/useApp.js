import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'

export const APP_GROUP = 'key:app'

/* Fixed artwork (generated once at build time — never regenerated at runtime) */
export const EAGLE_ART = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E'

export const ROOM_IMAGES = ['data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E', 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E', 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E', 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E', 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 600 400%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23170d2b%22/%3E%3Cstop offset=%221%22 stop-color=%22%23080512%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22600%22 height=%22400%22 fill=%22url(%23g)%22/%3E%3Ctext x=%22300%22 y=%22255%22 font-size=%22200%22 text-anchor=%22middle%22%3E%F0%9F%A6%85%3C/text%3E%3C/svg%3E']

export const PHOTO_CREDITS = 'صور الغرف: Pexels · strohmi · Rush4 · melojordan94 · web3525 (Pixabay)'

function hashOf(str) {
  let h = 0
  const s = String(str || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000
  return h
}

export function roomImage(room) {
  if (room && room.imageUrl) return room.imageUrl
  return ROOM_IMAGES[hashOf(room && room.id) % ROOM_IMAGES.length]
}

export function roomCode(room) {
  if (!room) return '---'
  if (room.code) return String(room.code)
  return String(100 + (hashOf(room.id) % 900))
}

export const DEFAULT_SETTINGS = {
  appName: 'دردشة صوتية',
  tagline: 'حيث تلتقي الأصوات وتُصنع الصداقات',
  announcement: 'أهلاً بكم 🎙️ اختر غرفة وابدأ الكلام مع الأصدقاء',
  allowRoomCreation: false,
  giftEnabled: true,
  minTopup: 50,
  topupNote: 'بعد إرسال الطلب تؤكد الإدارة الشحن وتُضاف العملات لمحفظتك.',
  payChannel: 'محفظة إلكترونية',
  payName: '',
  payWallet: '',
}

export function fmt(n) {
  return Number(n || 0).toLocaleString('en-US')
}

export const PENDING_NAME_KEY = 'sawti_pending_name'

export function stashedName() {
  try {
    return localStorage.getItem(PENDING_NAME_KEY) || ''
  } catch (e) {
    return ''
  }
}

function clearStashedName() {
  try {
    localStorage.removeItem(PENDING_NAME_KEY)
  } catch (e) {
    /* ignore */
  }
}

/* ────────────────────────────────────────────────────────────────
   One shared data layer for the whole app.
   Before: every page switch re-read the profile, settings and wallet,
   so each tab showed a loading skeleton again. Now each of those is
   read and subscribed ONCE at the shell, and every page renders them
   instantly from memory.
   ──────────────────────────────────────────────────────────────── */

function useAuthUserRaw() {
  const [user, setUser] = useState(() => auth.getCurrentUser())
  useEffect(() => {
    const off = auth.onAuthChange((u) => setUser(u || null))
    return () => {
      if (typeof off === 'function') off()
    }
  }, [])
  return user
}

function useSettingsRaw() {
  const { data, loading } = useLiveShared('settings', { limit: 1 })
  const row = data && data.length ? data[0] : null
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...(row || {}) }), [row])
  return { settings, settingsId: row ? row.id : 'main', loading }
}

function useWalletRaw(user) {
  const userId = user && user.id
  // Wallet balance is a ledger total: never cap this read at the newest
  // 250 entries, or older credits/debits silently disappear from the balance.
  // Local storage supports an uncapped select (limit: null).
  const { data, loading } = useLiveShared('wallet', {
    filters: userId ? { userId } : { userId: '__none__' },
    order: '-createdAt',
    limit: null,
  })
  const rows = useMemo(
    () => (data || []).filter((r) => userId && r.userId === userId),
    [data, userId]
  )
  const balance = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [rows]
  )
  return { rows, balance, loading }
}

/* Profile rows are read on almost every screen — keep them in memory so a page
   switch renders instantly instead of waiting for another round trip. */
const _profileCache = new Map() // userId -> { row, at }
const PROFILE_FRESH_MS = 15000

function _cacheProfile(userId, row) {
  if (userId && row) _profileCache.set(userId, { row, at: Date.now() })
}

function useProfileRaw(user) {
  const userId = user && user.id
  const cached = userId && _profileCache.get(userId)
  const [profile, setProfile] = useState(cached ? cached.row : null)
  const [loading, setLoading] = useState(!cached)

  useEffect(() => {
    let alive = true
    if (!user) {
      setProfile(null)
      setLoading(false)
      return () => {}
    }
    const hit = _profileCache.get(user.id)
    if (hit) {
      setProfile(hit.row)
      setLoading(false)
      if (Date.now() - hit.at < PROFILE_FRESH_MS) return () => {}
    }
    ;(async () => {
      try {
        const id = 'u_' + user.id
        const existing = await db.getShared('profiles', id)
        if (existing) {
          _cacheProfile(user.id, existing)
          if (alive) setProfile(existing)
        } else {
          const wanted = stashedName()
          try {
            await db.insertShared(
              'profiles',
              {
                userId: user.id,
                name: wanted || user.displayName || (user.email || '').split('@')[0] || 'مستخدم',
                email: user.email || '',
                avatarUrl: user.avatarUrl || '',
                role: 'user',
                banned: false,
                joinedAt: new Date().toISOString(),
              },
              id,
              { groupId: APP_GROUP, visibleTo: 'creator-and-admin' }
            )
            clearStashedName()
          } catch (e) {
            /* row already created from another device */
          }
          const again = await db.getShared('profiles', id)
          _cacheProfile(user.id, again)
          if (alive && again) setProfile(again)
        }
      } catch (e) {
        /* offline / read refused */
      }
      if (alive) setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [userId])

  return { profile, loading }
}

function useRoomsRaw() {
  const { data, loading } = useLiveShared('rooms', { order: '-createdAt' })
  const rooms = useMemo(() => data || [], [data])
  return { rooms, loading }
}

const AppDataContext = createContext(null)

/** Wraps the whole app once: user, profile, settings and wallet live here. */
export function AppDataProvider({ children }) {
  const user = useAuthUserRaw()
  const isOwner = useMemo(() => (user ? auth.isAppOwner() : false), [user])
  const { profile, loading: profileLoading } = useProfileRaw(user)
  const { settings, settingsId, loading: settingsLoading } = useSettingsRaw()
  const { rows: walletRows, balance, loading: walletLoading } = useWalletRaw(user)
  const { rooms, loading: roomsLoading } = useRoomsRaw()

  const value = useMemo(
    () => ({
      user,
      isOwner,
      profile,
      profileLoading,
      settings,
      settingsId,
      settingsLoading,
      walletRows,
      balance,
      walletLoading,
      rooms,
      roomsLoading,
    }),
    [user, isOwner, profile, profileLoading, settings, settingsId, settingsLoading, walletRows, balance, walletLoading, rooms, roomsLoading]
  )

  return createElement(AppDataContext.Provider, { value }, children)
}

function useAppData() {
  return useContext(AppDataContext)
}

export function useAuthUser() {
  const ctx = useAppData()
  return ctx ? ctx.user : null
}

/** True only for the app's owner account — synchronous, safe to render on. */
export function useIsOwner() {
  const ctx = useAppData()
  return !!(ctx && ctx.isOwner)
}

export function useSettings() {
  const ctx = useAppData()
  if (ctx) return { settings: ctx.settings, settingsId: ctx.settingsId, loading: ctx.settingsLoading }
  return { settings: DEFAULT_SETTINGS, settingsId: 'main', loading: false }
}

export function useWallet() {
  const ctx = useAppData()
  if (ctx) return { rows: ctx.walletRows, balance: ctx.balance, loading: ctx.walletLoading }
  return { rows: [], balance: 0, loading: false }
}

export function useMyProfile() {
  const ctx = useAppData()
  if (ctx) return { profile: ctx.profile, loading: ctx.profileLoading }
  return { profile: null, loading: false }
}

/** Rooms are read once for the whole app, so leaving a room or switching a tab
 *  shows the list (and the room) instantly instead of re-fetching. */
export function useRooms() {
  const ctx = useAppData()
  if (ctx) return { rooms: ctx.rooms, loading: ctx.roomsLoading }
  return { rooms: [], loading: false }
}

export function roleOf(profile, isOwner) {
  if (isOwner) return 'owner'
  const r = profile && profile.role
  if (r === 'agent' || r === 'owner') return r
  return 'user'
}

export const ROLE_LABEL = {
  owner: 'المالك',
  agent: 'وكيل',
  user: 'مستخدم',
}

export function timeAgo(iso) {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  const diff = Math.max(0, Date.now() - then)
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'الآن'
  if (m < 60) return `قبل ${m} د`
  const h = Math.floor(m / 60)
  if (h < 24) return `قبل ${h} س`
  const d = Math.floor(h / 24)
  if (d < 30) return `قبل ${d} ي`
  return new Date(iso).toLocaleDateString('ar-EG')
}

export function clockOf(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  } catch (e) {
    return ''
  }
}

export function initialsOf(name) {
  const s = String(name || 'م').trim()
  return s.slice(0, 1)
}
