import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import { getHeaders } from '../lib/_headers'
import { sdkFetch } from '../lib/_fetch'
import { throwFromResponse } from '../lib/_errors'

export const APP_GROUP = 'key:app'

/* Fixed artwork (generated once at build time — never regenerated at runtime) */
export const EAGLE_ART =
  'https://api.whacka.app/storage/v1/object/public/app-images/projects/5ff719e3-e1d6-48ed-a1b6-7472e7c8b25f/gen-fc495fe4-1793150369742.webp'

const _IMG_BASE = 'https://api.whacka.app/storage/v1/object/public/app-images/5ff719e3-e1d6-48ed-a1b6-7472e7c8b25f/'

export const ROOM_IMAGES = [
  _IMG_BASE + 'b94ef5b1-e230-4af7-8190-50fa30203256.jpg',
  _IMG_BASE + '3681406b-47c4-4ef9-ba02-207618eaf211.jpg',
  _IMG_BASE + 'a8b62535-a539-4dd6-9808-b22ae8d791a6.jpg',
  _IMG_BASE + 'e7286b9b-a939-4f35-875d-59ff97626107.jpg',
  _IMG_BASE + 'a4aa1e10-4089-479b-9efa-fc6a8f4e28cc.jpg',
]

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
  const [remote, setRemote] = useState({})
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let alive = true
    let timer
    const load = async () => {
      try {
        const res = await sdkFetch('/api/settings/public', { headers: getHeaders() }, { route: 'settings/public' })
        if (!res.ok) await throwFromResponse(res, 'Settings load failed', 'settings/public')
        const body = await res.json()
        if (alive) setRemote(body.settings && typeof body.settings === 'object' ? body.settings : {})
      } catch {
        // Keep safe defaults and retry on the next poll.
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    timer = setInterval(load, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [])
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...remote }), [remote])
  return { settings, settingsId: 'server', loading }
}

function useWalletRaw(user) {
  const userId = user && user.id
  const [rows, setRows] = useState([])
  const [balance, setBalance] = useState(0)
  const [loading, setLoading] = useState(!!userId)

  useEffect(() => {
    let alive = true
    let timer
    if (!userId) {
      setRows([])
      setBalance(0)
      setLoading(false)
      return () => {}
    }
    const load = async (initial = false) => {
      try {
        const res = await sdkFetch('/api/wallet/me', {
          method: 'GET',
          headers: getHeaders(),
        }, { route: 'wallet' })
        if (!res.ok) await throwFromResponse(res, 'Wallet request failed', 'wallet')
        const data = await res.json()
        if (!alive) return
        setBalance(Number(data.balance) || 0)
        setRows(Array.isArray(data.transactions) ? data.transactions : [])
      } catch (error) {
        if (initial && alive) console.warn('[wallet] server read failed:', error)
      } finally {
        if (initial && alive) setLoading(false)
      }
    }
    void load(true)
    timer = setInterval(() => { void load(false) }, 15000)
    return () => {
      alive = false
      if (timer) clearInterval(timer)
    }
  }, [userId])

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

function useRoomsRaw(user) {
  const userId = user && user.id
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(Boolean(userId))
  const [refreshKey, setRefreshKey] = useState(0)
  const refreshRooms = useCallback(() => setRefreshKey(value => value + 1), [])

  useEffect(() => {
    let alive = true
    let timer = null
    if (!userId) {
      setRooms([])
      setLoading(false)
      return () => {}
    }
    setLoading(true)
    const load = async (initial = false) => {
      try {
        const res = await sdkFetch('/api/rooms', {
          method: 'GET',
          headers: getHeaders(),
        }, { route: 'rooms' })
        if (!res.ok) await throwFromResponse(res, 'Rooms request failed', 'rooms')
        const data = await res.json()
        if (alive) setRooms(Array.isArray(data.items) ? data.items : [])
      } catch (error) {
        if (initial && alive) console.warn('[rooms] server read failed:', error)
      } finally {
        if (initial && alive) setLoading(false)
      }
    }
    void load(true)
    timer = setInterval(() => { void load(false) }, 15000)
    return () => {
      alive = false
      if (timer) clearInterval(timer)
    }
  }, [userId, refreshKey])

  return { rooms, loading, refreshRooms }
}

const AppDataContext = createContext(null)

/** Wraps the whole app once: user, profile, settings and wallet live here. */
export function AppDataProvider({ children }) {
  const user = useAuthUserRaw()
  const isOwner = useMemo(() => (user ? auth.isAppOwner() : false), [user])
  const { profile, loading: profileLoading } = useProfileRaw(user)
  const { settings, settingsId, loading: settingsLoading } = useSettingsRaw()
  const { rows: walletRows, balance, loading: walletLoading } = useWalletRaw(user)
  const { rooms, loading: roomsLoading, refreshRooms } = useRoomsRaw(user)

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
      refreshRooms,
    }),
    [user, isOwner, profile, profileLoading, settings, settingsId, settingsLoading, walletRows, balance, walletLoading, rooms, roomsLoading, refreshRooms]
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
  if (ctx) return { rooms: ctx.rooms, loading: ctx.roomsLoading, refreshRooms: ctx.refreshRooms }
  return { rooms: [], loading: false, refreshRooms: () => {} }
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
