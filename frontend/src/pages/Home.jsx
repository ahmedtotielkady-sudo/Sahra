import { useEffect, useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Plus, Radio, X, Loader2, Mic2, Crown, Lock, Megaphone, Search, Heart,
  ChevronLeft, Fingerprint, ShieldCheck, Globe2,
} from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import {
  useAuthUser, useMyProfile, useSettings, useWallet, useRooms, roleOf, APP_GROUP, fmt,
  roomImage, roomCode, EAGLE_ART, PHOTO_CREDITS,
} from '../hooks/useApp'
import TopBar from '../components/TopBar'

const EMOJIS = ['🌙', '🎼', '🎧', '🎮', '💬', '👑', '🎤', '🔥', '🌸', '⚽']
const TABS = [
  { id: 'all', label: 'جميع الغرف' },
  { id: 'hot', label: 'الأكثر نشاطاً' },
  { id: 'fav', label: 'المفضلة' },
]

function Thumb({ room, className = '' }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className={`${className} bg-gradient-to-br from-violet-600/50 via-fuchsia-700/40 to-[#150d26] grid place-items-center`}>
        <span className="text-2xl">{room?.emoji || '🎙️'}</span>
      </div>
    )
  }
  return (
    <img
      src={roomImage(room)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  )
}

/* activity counts are one small aggregate — keep the last answer for a minute
   so re-entering the rooms tab paints instantly instead of waiting for it. */
let _activityCache = { map: null, at: 0 }
const ACTIVITY_TTL_MS = 60000

export default function Home() {
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const navigate = useNavigate()
  const { settings } = useSettings()
  const { profile } = useMyProfile(user)
  const { balance } = useWallet(user)
  const role = roleOf(profile, isOwner)
  const canCreate = isOwner || role === 'agent' || settings.allowRoomCreation

  const { rooms, loading } = useRooms()
  const list = (rooms || []).filter((r) => r.isActive !== false)

  // the owner badge count comes from one aggregate, not a full list subscription
  const [pending, setPending] = useState(0)
  useEffect(() => {
    if (!isOwner) {
      setPending(0)
      return
    }
    let alive = true
    db.countShared('requests', { status: 'pending' })
      .then((n) => {
        if (alive) setPending(n || 0)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [isOwner])

  const [activity, setActivity] = useState({})
  useEffect(() => {
    let alive = true
    const fresh = _activityCache.map && Date.now() - _activityCache.at < ACTIVITY_TTL_MS
    if (fresh) setActivity(_activityCache.map)
    ;(async () => {
      try {
        const buckets = await db.groupByShared('messages', 'roomId', { limit: 50 })
        const map = {}
        ;(buckets || []).forEach((b) => {
          map[b.key] = b.count
        })
        _activityCache = { map, at: Date.now() }
        if (alive) setActivity(map)
      } catch (e) {
        /* ignore */
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const favKey = 'sawti_favs_' + (user?.id || 'guest')
  const [favs, setFavs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(favKey) || '[]')
    } catch (e) {
      return []
    }
  })

  function toggleFav(id) {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(favKey, JSON.stringify(next))
      } catch (e) {
        /* ignore */
      }
      return next
    })
  }

  const visible = useMemo(() => {
    let out = list
    if (tab === 'fav') out = out.filter((r) => favs.includes(r.id))
    if (tab === 'hot') out = [...out].sort((a, b) => (activity[b.id] || 0) - (activity[a.id] || 0))
    const q = query.trim()
    if (q) {
      out = out.filter(
        (r) =>
          (r.name || '').includes(q) ||
          (r.topic || '').includes(q) ||
          roomCode(r).includes(q)
      )
    }
    return out
  }, [list, tab, favs, activity, query])

  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ name: '', topic: '', emoji: '🌙', seats: 10 })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const displayName = profile?.name || user?.displayName || 'مستخدم'

  async function createRoom() {
    if (!form.name.trim()) {
      setErr('اكتب اسماً للغرفة')
      return
    }
    setSaving(true)
    setErr('')
    try {
      const res = await db.insertShared(
        'rooms',
        {
          name: form.name.trim(),
          topic: form.topic.trim() || 'غرفة صوتية مفتوحة',
          emoji: form.emoji,
          code: String(100 + Math.floor(Math.random() * 900)),
          seats: Number(form.seats) || 10,
          hostId: user.id,
          hostName: displayName,
          isActive: true,
        },
        undefined,
        { groupId: APP_GROUP, visibleTo: 'public' }
      )
      const newId = Array.isArray(res)
        ? res[0] && res[0].id
        : res && typeof res === 'object'
        ? res.id || (res.record && res.record.id)
        : res
      setShowCreate(false)
      setForm({ name: '', topic: '', emoji: '🌙', seats: 10 })
      if (newId && typeof newId === 'string') navigate('/room/' + newId)
    } catch (e) {
      setErr(e.message || 'تعذر إنشاء الغرفة')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto relative">
      {/* hero artwork */}
      <div className="absolute inset-x-0 top-0 h-56 overflow-hidden pointer-events-none">
        <img src={EAGLE_ART} alt="" className="w-full h-full object-cover object-[center_20%] opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0a0613]/50 via-[#0a0613]/70 to-[#0a0613]" />
      </div>

      <div className="relative max-w-6xl mx-auto w-full px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-28 md:pb-10">
        <header className="mb-5">
          <TopBar user={user} profile={profile} balance={balance} role={role} badge={isOwner ? pending : 0} />
        </header>

        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h1 className="font-logo text-3xl md:text-4xl leading-tight gold-text">
              {settings.appName}
            </h1>
            <p className="text-[10px] tracking-[0.32em] text-amber-200/50">VOICE LIVE</p>
          </div>
          {isOwner && (
            <button
              onClick={() => navigate('/owner')}
              className="press shrink-0 flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-2 text-[11px] font-bold text-amber-200"
            >
              <ShieldCheck size={13} /> تحكم المالك
              {pending > 0 && (
                <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-[9px] grid place-items-center">
                  {pending}
                </span>
              )}
            </button>
          )}
        </div>

        <div className="mb-4 rounded-2xl panel px-3.5 py-2.5 flex items-start gap-2.5">
          <Megaphone size={15} className="text-amber-300 shrink-0 mt-0.5" />
          <p className="text-[11.5px] leading-relaxed text-white/60">{settings.announcement}</p>
        </div>

        {profile && !profile.country && (
          <button
            onClick={() => navigate('/profile')}
            className="press mb-4 w-full flex items-center gap-2.5 rounded-2xl border border-amber-300/30 bg-amber-400/[0.09] px-3.5 py-2.5 text-right"
          >
            <Globe2 size={15} className="text-amber-300 shrink-0" />
            <span className="flex-1 text-[11.5px] leading-relaxed text-amber-100/80">
              اختر بلدك — يُحدَّد مرة واحدة فقط
            </span>
            <ChevronLeft size={15} className="text-amber-200/60 shrink-0" />
          </button>
        )}
        {/* search */}
        <div className="relative mb-4">
          <Search size={17} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/30" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن غرفة…"
            className="field pe-4 ps-11"
          />
        </div>

        {/* tabs */}
        <div className="flex gap-2 mb-4">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`press flex-1 rounded-2xl py-2.5 text-[12px] font-bold transition ${
                tab === t.id
                  ? 'btn-primary'
                  : 'bg-white/[0.05] border border-white/10 text-white/55'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-[12px] font-bold text-white/45 flex items-center gap-1.5">
            <Radio size={13} className="text-violet-300" />
            غرف مباشرة · {fmt(visible.length)}
          </h2>
          {canCreate ? (
            <button
              onClick={() => setShowCreate(true)}
              className="press flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-[11px] font-bold"
            >
              <Plus size={13} /> غرفة جديدة
            </button>
          ) : (
            <span className="text-[10px] text-white/25 flex items-center gap-1">
              <Lock size={11} /> إنشاء الغرف للوكلاء
            </span>
          )}
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[86px] rounded-3xl shimmer" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-3xl panel p-10 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-violet-500/[0.15] grid place-items-center mb-4">
              <Mic2 size={26} className="text-violet-300" />
            </div>
            <p className="font-display text-lg mb-1">
              {tab === 'fav' ? 'لا غرف في المفضلة' : query ? 'لا نتائج لهذا البحث' : 'لا توجد غرف بعد'}
            </p>
            <p className="text-sm text-white/40 mb-4">
              {tab === 'fav'
                ? 'اضغط القلب على أي غرفة لإضافتها هنا.'
                : canCreate
                ? 'أنشئ أول غرفة وابدأ استقبال الزوار.'
                : 'انتظر افتتاح الغرف من الإدارة أو الوكلاء.'}
            </p>
            {canCreate && !query && (
              <button onClick={() => setShowCreate(true)} className="btn-primary px-5 py-2.5 text-sm">
                إنشاء غرفة
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 md:gap-3">
            {visible.map((room, i) => (
              <div
                key={room.id}
                className="press group relative flex items-center gap-3 rounded-3xl panel p-2.5 hover:border-violet-400/35 animate-fade-up"
                style={{ animationDelay: `${i * 45}ms` }}
              >
                <Link to={'/room/' + room.id} className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <Thumb room={room} className="w-[74px] h-[66px] rounded-2xl" />
                    <span className="absolute -bottom-1 -left-1 w-6 h-6 rounded-full bg-[#120c22] border border-white/10 grid place-items-center text-[13px]">
                      {room.emoji || '🎙️'}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[14px] truncate flex items-center gap-1.5">
                      {room.hostId === user?.id && <Crown size={11} className="text-amber-300 shrink-0" />}
                      {room.name}
                    </p>
                    <p className="text-[10.5px] text-white/35 truncate mt-0.5">{room.topic || 'غرفة صوتية'}</p>
                    <div className="flex items-center gap-2.5 mt-1.5 text-[10px] text-white/45">
                      <span className="inline-flex items-center gap-1">
                        <Fingerprint size={10} /> ID: {roomCode(room)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mic2 size={10} /> {room.seats || 8} مقاعد
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-300/90">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-live-dot" /> مباشر
                      </span>
                    </div>
                  </div>
                </Link>

                <button
                  onClick={() => toggleFav(room.id)}
                  className={`press w-8 h-8 rounded-full grid place-items-center shrink-0 ${
                    favs.includes(room.id) ? 'text-rose-400' : 'text-white/25'
                  }`}
                  aria-label="المفضلة"
                >
                  <Heart size={15} fill={favs.includes(room.id) ? 'currentColor' : 'none'} />
                </button>
                <Link to={'/room/' + room.id} className="press w-6 h-8 grid place-items-center text-white/20 shrink-0">
                  <ChevronLeft size={16} />
                </Link>
              </div>
            ))}
          </div>
        )}

        <p className="text-center text-[9px] text-white/20 mt-6">{PHOTO_CREDITS}</p>
      </div>

      {canCreate && (
        <button
          onClick={() => setShowCreate(true)}
          className="md:hidden fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] left-4 z-20 w-14 h-14 rounded-full btn-primary grid place-items-center glow-violet"
          aria-label="غرفة جديدة"
        >
          <Plus size={22} strokeWidth={2.6} />
        </button>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setShowCreate(false)}
        >
          <div
            className="w-full md:max-w-md panel rounded-t-3xl md:rounded-3xl p-5 overflow-y-auto"
            style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl">غرفة جديدة</h3>
              <button onClick={() => setShowCreate(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center">
                <X size={16} />
              </button>
            </div>

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">اسم الغرفة</label>
            <input
              className="field mb-3"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="مثال: سوالف الليل"
              maxLength={40}
            />

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">الموضوع</label>
            <input
              className="field mb-3"
              value={form.topic}
              onChange={(e) => setForm({ ...form, topic: e.target.value })}
              placeholder="عن ماذا تتحدثون؟"
              maxLength={80}
            />

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">الرمز</label>
            <div className="flex flex-wrap gap-2 mb-4">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => setForm({ ...form, emoji: e })}
                  className={`w-11 h-11 rounded-2xl text-xl grid place-items-center border transition ${
                    form.emoji === e ? 'bg-violet-500/25 border-violet-400/60' : 'bg-white/5 border-white/10'
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">سعة الغرفة</label>
            <div className="grid grid-cols-4 gap-2 mb-4">
              {[10, 15, 20, 25].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setForm({ ...form, seats: n })}
                  className={`press rounded-2xl py-2.5 text-[12px] font-bold border transition ${
                    Number(form.seats) === n
                      ? 'bg-violet-500/25 border-violet-400/60 text-white'
                      : 'bg-white/5 border-white/10 text-white/55'
                  }`}
                >
                  {n} مقعد
                </button>
              ))}
            </div>

            {err && <p className="text-xs text-rose-300 mb-3">{err}</p>}

            <button
              onClick={createRoom}
              disabled={saving}
              className="btn-primary w-full py-3 flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              إنشاء الغرفة
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
