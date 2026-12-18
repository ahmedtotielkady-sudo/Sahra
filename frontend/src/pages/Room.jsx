import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, Mic, MicOff, Send, Gift, X, Loader2, Play, Pause, Trash2, Radio,
  Crown, Square, MoreVertical, Smile, Fingerprint, LogOut, Link2, Check, Pencil, Users,
  ShieldBan, VolumeX, Volume2, Settings2, PlayCircle, UserX, Megaphone, Bot, Armchair, Gamepad2, MessageCircle, Gift as GiftIcon,
} from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import { realtime } from '../lib/realtime'
import { audio } from '../lib/audio'
import {
  useAuthUser, useMyProfile, useSettings, useWallet, useRooms, roleOf, APP_GROUP, fmt,
  roomCode, clockOf, initialsOf,
} from '../hooks/useApp'
import TopBar from '../components/TopBar'
import { getAiControl, getRoomBotConfig, setRoomBotConfig, answerAppQuestion, isAiAvailable, isAutoReplyCandidate, speakLocal } from '../lib/sahra-ai'

const EMOJIS = ['😀', '😂', '🥰', '😍', '🔥', '👍', '❤️', '🌹', '🎉', '👑', '🎤', '🌙']
const ROOM_EMOJIS = ['🌙', '🎼', '🎧', '🎮', '💬', '👑', '🎤', '🔥', '🌸', '⚽']

function VoiceBubble({ url, mine }) {
  const ref = useRef(null)
  const [playing, setPlaying] = useState(false)

  function toggle() {
    if (!ref.current) {
      ref.current = new Audio(url)
      ref.current.onended = () => setPlaying(false)
    }
    if (playing) {
      ref.current.pause()
      setPlaying(false)
    } else {
      ref.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    }
  }

  useEffect(() => {
    return () => {
      if (ref.current) {
        ref.current.pause()
        ref.current = null
      }
    }
  }, [])

  return (
    <button onClick={toggle} className="flex items-center gap-2.5 min-w-[150px]">
      <span className={`w-9 h-9 rounded-full grid place-items-center ${mine ? 'bg-white/25' : 'bg-violet-500/30'}`}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </span>
      <span className="flex items-end gap-0.5 h-6">
        {[5, 12, 8, 16, 9, 14, 6, 11, 7].map((h, i) => (
          <span
            key={i}
            className={`w-1 rounded-full ${mine ? 'bg-white/70' : 'bg-violet-300/80'} ${playing ? 'eq-bar' : ''}`}
            style={{ height: h + 'px', animationDelay: `${i * 90}ms` }}
          />
        ))}
      </span>
      <span className="text-[10px] opacity-70">صوتية</span>
    </button>
  )
}

export default function Room() {
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const { settings } = useSettings()
  const { profile } = useMyProfile(user)
  const { balance } = useWallet(user)
  const role = roleOf(profile, isOwner)
  const myName = profile?.name || user?.displayName || 'مستخدم'

  const { rooms, loading: roomsLoading } = useRooms()
  const room = (rooms || []).find((r) => r.id === id)

  const { data: msgRows, loading: msgLoading } = useLiveShared('messages', {
    filters: { roomId: id },
    order: '-createdAt',
    limit: 120,
  })
  const messages = useMemo(() => [...(msgRows || [])].reverse(), [msgRows])
  // The ticker only announces events that actually exist in this room's local message history.
  const roomTickerItems = useMemo(() => messages.filter((m) =>
    !m.hidden && (m.kind === 'gift' || m.kind === 'win' || m.kind === 'achievement')
  ).slice(-12).reverse().map((m) => ({
    id: m.id,
    text: m.kind === 'gift'
      ? `🎁 ${m.userName || 'عضو'} أرسل ${m.giftName || 'هدية'}`
      : m.kind === 'win'
        ? `🏆 ${m.userName || 'عضو'} فاز ${m.prizeName || m.text || 'بجائزة'}`
        : `⭐ ${m.userName || 'عضو'} حقق إنجازًا ${m.achievementName || ''}`,
  })), [messages])

  const { data: giftRows } = useLiveShared('gifts', { order: 'createdAt' })
  const gifts = (giftRows || []).filter((g) => g.active !== false)

  const [listeners, setListeners] = useState([])
  const [text, setText] = useState('')
  const messageInputRef = useRef(null)
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [showGifts, setShowGifts] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [showTools, setShowTools] = useState(false)
  const [showEmoji, setShowEmoji] = useState(false)
  const [giftBusy, setGiftBusy] = useState('')
  const [copied, setCopied] = useState(false)
  const [seatSheet, setSeatSheet] = useState(null)
  const [showEdit, setShowEdit] = useState(false)
  const [edit, setEdit] = useState({ name: '', topic: '', emoji: '🌙', seats: 10 })
  const [saving, setSaving] = useState(false)
  const [botOpen, setBotOpen] = useState(false)
  const [botQuestion, setBotQuestion] = useState('')
  const [botAnswer, setBotAnswer] = useState('أهلاً بيك ❤️ أنا مساعد سهرة المحلي. اسألني عن استخدام التطبيق.')
  const [botVoice, setBotVoice] = useState(false)
  const [botConfig, setBotConfig] = useState(() => getRoomBotConfig(id))
  const aiControl = getAiControl()
  const botAvailable = isAiAvailable({ enabled: botConfig.enabled, emergencyStop: botConfig.emergencyStop })

  const recRef = useRef(null)
  const localMicRef = useRef(null)
  const [localMicOpen, setLocalMicOpen] = useState(false)
  useEffect(() => { setBotConfig(getRoomBotConfig(id)); setBotOpen(false) }, [id])
  const scrollRef = useRef(null)
  const autoReplyTimer = useRef(null)
  const lastAutoReplyId = useRef(null)
  const autoReplyInitialized = useRef(false)

  // Release both the local microphone stream and any voice-message recorder on exit.
  useEffect(() => () => {
    const stream = localMicRef.current
    localMicRef.current = null
    if (stream) stream.getTracks().forEach((track) => track.stop())
    const active = recRef.current
    recRef.current = null
    if (active) {
      try { active.cancel() } catch {}
    }
  }, [])

  useEffect(() => {
    if (!user || !id) return
    let live
    try {
      live = realtime.presence('sawti-room-' + id, {
        name: myName,
        avatar: profile?.avatarUrl || '',
        userId: user.id,
      })
      live.onSync((users) => setListeners(users || []))
    } catch (e) {
      /* presence unavailable */
    }
    return () => {
      if (live) live.leave()
    }
  }, [id, myName, profile && profile.avatarUrl, user && user.id])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  // room powers — granted to the app owner and to the room's own host
  const isHost = !!user && !!room && room.hostId === user.id
  const canManage = isOwner || isHost
  const canConfigure = canManage
  const mutedIds = (room && room.mutedIds) || []
  const kickedIds = (room && room.kickedIds) || []
  const isMuted = !!user && mutedIds.includes(user.id)
  const isKicked = !!user && kickedIds.includes(user.id)
  const banned = !!profile?.banned
  const closed = room && room.isActive === false

  // Only the room host's device runs the responder, preventing duplicate bot messages.
  useEffect(() => {
    if (autoReplyTimer.current) clearTimeout(autoReplyTimer.current)
    if (!botAvailable || !botConfig.features.autoReply || !isHost || !room || room.chatLocked || closed) return
    const latest = [...messages].reverse().find((m) => !m.hidden && m.kind === 'text' && !m.isBot && m.userId !== ('sahra-bot:' + id))
    if (!autoReplyInitialized.current) { autoReplyInitialized.current = true; lastAutoReplyId.current = latest?.id || null; return }
    if (!latest || !isAutoReplyCandidate(latest.text) || lastAutoReplyId.current === latest.id) return
    const humanReplied = messages.some((m) => !m.hidden && !m.isBot && m.userId !== ('sahra-bot:' + id) && m.id !== latest.id &&
      new Date(m.createdAt || 0).getTime() > new Date(latest.createdAt || 0).getTime())
    if (humanReplied) return
    lastAutoReplyId.current = latest.id
    autoReplyTimer.current = setTimeout(async () => {
      try {
        await db.insertShared('messages', {
          roomId: id,
          userId: 'sahra-bot:' + id,
          userName: botConfig.displayName || 'مساعد سهرة',
          avatarUrl: '',
          role: 'bot',
          kind: 'text',
          text: answerAppQuestion(latest.text),
          isBot: true,
          botLabel: 'روبوت',
        }, undefined, { groupId: APP_GROUP, visibleTo: 'public', writableBy: 'anyone' })
      } catch (e) {
        setErr('تعذر إرسال رد روبوت سهرة تلقائيًا.')
      }
    }, 3500)
    return () => { if (autoReplyTimer.current) clearTimeout(autoReplyTimer.current) }
  }, [messages, botAvailable, botConfig.features.autoReply, botConfig.displayName, isHost, room && room.id, room && room.chatLocked, closed, id])


  const capacity = Number(room && room.seats) || 10
  const compactSeats = capacity > 12

  const seats = useMemo(() => {
    const out = []
    if (room) {
      const hostLive = listeners.find((l) => l.userId === room.hostId)
      out.push({
        key: 'host',
        name: room.hostName || (hostLive && hostLive.name) || 'المضيف',
        avatar: (hostLive && hostLive.avatar) || '',
        userId: room.hostId,
        host: true,
      })
    }
    listeners.forEach((l, i) => {
      if (!l || !l.name) return
      if (room && l.userId === room.hostId) return
      out.push({ key: 'l' + i, name: l.name, avatar: l.avatar || '', userId: l.userId, host: false })
    })
    const filled = out.slice(0, capacity)
    while (filled.length < capacity) filled.push({ key: 'e' + filled.length, empty: true })
    return filled
  }, [room && room.id, room && room.hostName, listeners, capacity])

  function fail(msg) {
    setErr(msg)
  }

  async function sendMessage(payload) {
    await db.insertShared(
      'messages',
      {
        roomId: id,
        userId: user.id,
        userName: myName,
        avatarUrl: profile?.avatarUrl || '',
        role,
        ...payload,
      },
      undefined,
      { groupId: APP_GROUP, visibleTo: 'public', writableBy: 'anyone' }
    )
  }

  function askLocalBot() {
    const question = botQuestion.trim()
    if (!question) return
    const answer = answerAppQuestion(question)
    setBotAnswer(answer)
    setBotQuestion('')
    if (botVoice && botConfig.features.voice) {
      const spoken = speakLocal(answer, botConfig.dialect)
      if (!spoken) setErr('محرك النطق غير متاح على هذا الجهاز؛ يمكنك قراءة الرد كتابةً.')
    }
  }

  function toggleLocalBot() {
    try {
      const next = setRoomBotConfig(id, { enabled: !botConfig.enabled })
      setBotConfig(next)
    } catch (e) { setErr(e.message || 'تعذر تحديث المساعد') }
  }

  async function sendText() {
    const body = text.trim()
    if (!body || sending) return
    if (isMuted) {
      fail('أنت مكتوم في هذه الغرفة — لا يمكنك إرسال رسائل')
      return
    }
    if (closed && !canManage) {
      fail('الغرفة مغلقة حالياً — لا يمكن إرسال رسائل')
      return
    }
    if (room && room.chatLocked && !canManage) {
      fail('المضيف أغلق الكتابة العامة — المضيف وحده يتحدث الآن')
      return
    }
    setSending(true)
    setErr('')
    try {
      await sendMessage({ kind: 'text', text: body })
      setText('')
      setShowEmoji(false)
    } catch (e) {
      fail(e.message || 'تعذر إرسال الرسالة')
    } finally {
      setSending(false)
    }
  }

  async function toggleLocalMicrophone() {
    if (isMuted) {
      fail('أنت مكتوم في هذه الغرفة')
      return
    }
    if (room && room.chatLocked && !canManage) {
      fail('المضيف أغلق الصوت في الغرفة')
      return
    }
    if (localMicRef.current) {
      localMicRef.current.getTracks().forEach((track) => track.stop())
      localMicRef.current = null
      setLocalMicOpen(false)
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      fail('فتح الميكروفون غير مدعوم على هذا الجهاز')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      localMicRef.current = stream
      setLocalMicOpen(true)
      setErr('')
    } catch (e) {
      const denied = e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError' || e?.name === 'SecurityError'
      fail(denied
        ? 'اسمح لتطبيق سهرة باستخدام الميكروفون من نافذة الإذن أو إعدادات الهاتف.'
        : 'تعذر فتح الميكروفون. تأكد من عدم استخدامه في تطبيق آخر.')
    }
  }

  async function startRecording() {
    if (isMuted) {
      fail('أنت مكتوم في هذه الغرفة')
      return
    }
    if (room && room.chatLocked && !canManage) {
      fail('المضيف أغلق الكتابة العامة — المضيف وحده يتحدث الآن')
      return
    }
    if (!audio.isSupported) {
      fail('الميكروفون غير مدعوم على هذا الجهاز')
      return
    }
    setErr('')
    try {
      const rec = await audio.record()
      recRef.current = rec
      setRecording(true)
    } catch (e) {
      const denied = e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError' || e?.name === 'SecurityError'
      fail(denied
        ? 'اسمح لتطبيق سهرة باستخدام الميكروفون من نافذة الإذن أو إعدادات الهاتف، ثم جرّب مرة أخرى.'
        : 'تعذر فتح الميكروفون. تأكد من عدم استخدامه في تطبيق آخر.')
    }
  }

  async function stopRecording(send) {
    const rec = recRef.current
    recRef.current = null
    setRecording(false)
    if (!rec) return
    if (!send) {
      try {
        rec.cancel()
      } catch (e) {
        /* ignore */
      }
      return
    }
    setUploading(true)
    try {
      const { blob } = await rec.saveLocal()
      if (blob.size > 1024 * 1024) {
        fail('حجم الرسالة الصوتية أكبر من 1 ميجابايت — سجل مقطعًا أقصر')
        return
      }
      const audioUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('تعذر قراءة التسجيل الصوتي'))
        reader.readAsDataURL(blob)
      })
      await sendMessage({ kind: 'voice', audioUrl, text: '🎙️ رسالة صوتية' })
    } catch (e) {
      fail('تعذر حفظ الرسالة الصوتية')
    } finally {
      setUploading(false)
    }
  }

  async function sendGift(gift) {
    if (!settings.giftEnabled) return
    const price = Number(gift.price) || 0
    if (balance < price) {
      fail('رصيد العملات غير كافٍ — اشحن محفظتك')
      return
    }
    setGiftBusy(gift.id)
    setErr('')
    try {
      const hostId = room && room.hostId && room.hostId !== user.id ? room.hostId : null
      const ops = [
        {
          action: 'insertShared',
          collection: 'wallet',
          data: {
            userId: user.id,
            amount: -price,
            kind: 'gift_sent',
            note: 'هدية ' + (gift.name || ''),
            roomId: id,
            roomName: (room && room.name) || '',
          },
          groupId: APP_GROUP,
          visibleTo: 'user:' + user.id,
        },
      ]
      if (hostId) {
        ops.push({
          action: 'insertShared',
          collection: 'wallet',
          data: {
            userId: hostId,
            amount: Math.max(1, Math.round(price * 0.6)),
            kind: 'gift_received',
            note: `هدية ${gift.emoji || ''} ${gift.name || ''} من ${myName}`,
            roomId: id,
            roomName: (room && room.name) || '',
          },
          groupId: APP_GROUP,
          visibleTo: 'user:' + hostId,
        })
      }
      ops.push({
        action: 'insertShared',
        collection: 'messages',
        data: {
          roomId: id,
          userId: user.id,
          userName: myName,
          avatarUrl: profile?.avatarUrl || '',
          role,
          kind: 'gift',
          giftName: gift.name || '',
          giftEmoji: gift.emoji || '🎁',
          text: `${gift.emoji || '🎁'} أرسل ${gift.name || 'هدية'}`,
        },
        groupId: APP_GROUP,
        visibleTo: 'public',
        writableBy: 'anyone',
      })
      await db.batch(ops)
      setShowGifts(false)
    } catch (e) {
      fail(e.message || 'تعذر إرسال الهدية')
    } finally {
      setGiftBusy('')
    }
  }

  async function deleteMessage(m) {
    if (!m || !m.id) return
    setErr('')
    try {
      // the author removes their own row; a moderator hides someone else's
      if (m.userId === user.id) await db.deleteShared('messages', m.id)
      else await db.updateShared('messages', m.id, { hidden: true })
    } catch (e) {
      fail(e.message || 'تعذر حذف الرسالة')
    }
  }

  async function patchRoom(patch, okMsg) {
    setSaving(true)
    setErr('')
    try {
      await db.updateShared('rooms', id, patch)
      if (okMsg) setErr('')
      return true
    } catch (e) {
      fail(e.message || 'تعذر تنفيذ العملية')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function closeRoom() {
    const ok = await patchRoom({ isActive: false })
    if (ok) {
      setShowMenu(false)
      navigate('/')
    }
  }

  async function reopenRoom() {
    await patchRoom({ isActive: true })
    setShowMenu(false)
  }

  async function deleteRoom() {
    try {
      await db.deleteShared('rooms', id)
      setShowMenu(false)
      navigate('/')
    } catch (e) {
      fail(e.message || 'تعذر حذف الغرفة')
    }
  }

  async function copyLink() {
    const base = import.meta.env.VITE_APP_URL || window.location.origin
    try {
      await navigator.clipboard.writeText(`${base}/#/room/${id}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch (e) {
      fail('تعذر نسخ الرابط')
    }
    setShowMenu(false)
  }

  function openEdit() {
    setEdit({
      name: room.name || '',
      topic: room.topic || '',
      emoji: room.emoji || '🌙',
      notice: room.notice || '',
      seats: Number(room.seats) || 10,
    })
    setShowMenu(false)
    setShowEdit(true)
  }

  async function saveEdit() {
    if (!edit.name.trim()) {
      fail('اسم الغرفة مطلوب')
      return
    }
    const ok = await patchRoom({
      name: edit.name.trim(),
      topic: edit.topic.trim(),
      emoji: edit.emoji,
      notice: (edit.notice || '').trim(),
      seats: [10, 15, 20, 25].includes(Number(edit.seats)) ? Number(edit.seats) : 10,
    })
    if (ok) setShowEdit(false)
  }

  // host: lock the room so only the host team can write
  async function toggleChatLock() {
    const ok = await patchRoom({ chatLocked: !(room && room.chatLocked) })
    if (ok) setShowMenu(false)
  }

  async function muteUser(u) {
    if (!canManage || !u || !u.userId || u.userId === user.id) return
    const next = mutedIds.includes(u.userId)
      ? mutedIds.filter((x) => x !== u.userId)
      : [...mutedIds, u.userId]
    const ok = await patchRoom({ mutedIds: next })
    if (ok) setSeatSheet(null)
  }

  async function kickUser(u) {
    if (!canManage || !u || !u.userId || u.userId === user.id || u.userId === (room && room.hostId)) return
    const ok = await patchRoom({ kickedIds: [...kickedIds, u.userId] })
    if (ok) setSeatSheet(null)
  }

  async function unkick(u) {
    if (!canManage || !u) return
    const ok = await patchRoom({ kickedIds: kickedIds.filter((x) => x !== u) })
    if (ok) setSeatSheet(null)
  }

  if (!roomsLoading && !room) {
    return (
      <div className="flex-1 min-h-0 grid place-items-center px-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 mx-auto rounded-full bg-violet-500/15 grid place-items-center mb-4">
            <Radio size={26} className="text-violet-300" />
          </div>
          <p className="font-display text-xl mb-1">الغرفة غير موجودة</p>
          <p className="text-sm text-white/40 mb-5">ربما أُغلقت أو حُذفت من الإدارة.</p>
          <button onClick={() => navigate('/')} className="btn-primary px-5 py-2.5 text-sm">
            رجوع للغرف
          </button>
        </div>
      </div>
    )
  }

  if (isKicked && !canManage) {
    return (
      <div className="flex-1 min-h-0 grid place-items-center px-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/15 grid place-items-center mb-4">
            <UserX size={26} className="text-rose-300" />
          </div>
          <p className="font-display text-xl mb-1">تم إخراجك من الغرفة</p>
          <p className="text-sm text-white/40 mb-5">
            أخرجك مالك الغرفة «{room && room.hostName}». لا يمكنك المشاركة في هذه الغرفة حتى يسمح لك مرة أخرى.
          </p>
          <button onClick={() => navigate('/')} className="btn-primary px-5 py-2.5 text-sm">
            رجوع للغرف
          </button>
        </div>
      </div>
    )
  }

  const kickedPeople = kickedIds.map((kid) => {
    const live = listeners.find((l) => l.userId === kid)
    return { userId: kid, name: (live && live.name) || 'مستخدم', avatar: (live && live.avatar) || '' }
  })

  return (
    <div
      className="sahra-room-scene flex-1 min-h-0 flex flex-col relative overflow-hidden"
      style={room && (room.backgroundUrl || room.coverUrl || room.backgroundColor) ? { backgroundColor: room.backgroundColor || undefined, backgroundImage: room.backgroundUrl || room.coverUrl ? `linear-gradient(180deg, rgba(8,5,16,.58), rgba(8,5,16,.88)), url("${room.backgroundUrl || room.coverUrl}")` : undefined } : undefined}
    >
      <div className="pointer-events-none absolute inset-0 sahra-room-vignette" />

      <header className="relative shrink-0 px-3 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.6rem)] pb-2 z-20">
        <div className="max-w-4xl mx-auto w-full">
          <div className="flex items-center gap-2 mb-3">
            <button
              onClick={() => navigate('/')}
              className="press w-9 h-9 rounded-full bg-white/[0.07] border border-white/10 grid place-items-center shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight size={17} />
            </button>
            <div className="flex-1 min-w-0">
              <TopBar user={user} profile={profile} balance={balance} role={role} compact />
            </div>
          </div>

          <div className="rounded-3xl panel px-3 py-2.5 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-violet-500/25 grid place-items-center shrink-0 text-base">
              {(room && room.emoji) || '🎙️'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] leading-tight truncate flex items-center gap-1.5">
                {(room && room.name) || 'غرفة صوتية'}
                {canManage && <Crown size={12} className="text-amber-300 shrink-0" />}
              </p>
              <p className="text-[10px] text-white/40 flex items-center gap-1.5 mt-0.5">
                <Fingerprint size={9} /> ID: {roomCode(room)}
                <span className="text-white/20">·</span>
                <span className="flex items-center gap-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      closed ? 'bg-white/30' : 'bg-emerald-400 animate-live-dot'
                    }`}
                  />
                  {closed ? 'مغلقة' : `${listeners.length}/${capacity}`}
                </span>
              </p>
            </div>

            <button
              onClick={() => navigate('/')}
              className="press shrink-0 btn-gold px-3 py-2 text-[11px] flex items-center gap-1.5"
            >
              <LogOut size={12} /> مغادرة
            </button>

            <button
              onClick={() => setShowMenu((v) => !v)}
              className="press w-8 h-8 rounded-full bg-white/[0.07] border border-white/10 grid place-items-center shrink-0"
              aria-label="خيارات"
            >
              <MoreVertical size={15} />
            </button>
          </div>

          {showMenu && (
            <div className="absolute left-3 md:left-8 mt-1 w-56 rounded-2xl panel p-1.5 z-30 shadow-2xl">
              <button
                onClick={copyLink}
                className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] hover:bg-white/[0.08] flex items-center gap-2"
              >
                {copied ? <Check size={14} className="text-emerald-300" /> : <Link2 size={14} />}
                {copied ? 'تم نسخ الرابط' : 'نسخ رابط الغرفة'}
              </button>

              {canManage && (
                <button
                  onClick={toggleChatLock}
                  className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] hover:bg-white/[0.08] flex items-center gap-2"
                >
                  {room && room.chatLocked ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  {room && room.chatLocked ? 'فتح الكتابة للجميع' : 'قفل الكتابة (المضيف فقط)'}
                </button>
              )}

              {canConfigure && (
                <>
                  <button
                    onClick={openEdit}
                    className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] hover:bg-white/[0.08] flex items-center gap-2"
                  >
                    <Pencil size={14} /> تعديل بيانات الغرفة
                  </button>
                  {closed ? (
                    <button
                      onClick={reopenRoom}
                      className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] hover:bg-white/[0.08] flex items-center gap-2"
                    >
                      <PlayCircle size={14} /> إعادة فتح الغرفة
                    </button>
                  ) : (
                    <button
                      onClick={closeRoom}
                      className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] hover:bg-white/[0.08] flex items-center gap-2"
                    >
                      <Square size={14} /> إغلاق الغرفة
                    </button>
                  )}
                  {isOwner && (
                    <button
                      onClick={deleteRoom}
                      className="w-full text-right px-3 py-2.5 rounded-xl text-[13px] text-rose-300 hover:bg-rose-500/10 flex items-center gap-2"
                    >
                      <Trash2 size={14} /> حذف الغرفة نهائياً
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {room && (room.notice || room.chatLocked) && (
        <div className="relative shrink-0 px-3 md:px-8 pb-1">
          <div className="max-w-4xl mx-auto w-full space-y-1.5">
            {room.notice ? (
              <div className="rounded-2xl bg-amber-400/[0.1] border border-amber-300/25 px-3 py-2 flex items-start gap-2">
                <Megaphone size={13} className="text-amber-300 shrink-0 mt-0.5" />
                <p className="text-[11.5px] text-amber-100 leading-relaxed flex-1">{room.notice}</p>
                {canConfigure && (
                  <button onClick={openEdit} className="text-amber-200/60 hover:text-amber-200 shrink-0">
                    <Pencil size={11} />
                  </button>
                )}
              </div>
            ) : null}
            {room.chatLocked && (
              <div className="rounded-2xl bg-violet-500/[0.12] border border-violet-400/25 px-3 py-1.5 flex items-center gap-2">
                <VolumeX size={12} className="text-violet-200 shrink-0" />
                <p className="text-[10.5px] text-violet-100 flex-1">
                  الكتابة مقفلة — المضيف وحده يتحدث الآن
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Room activity ticker */}
      <div className="relative shrink-0 px-3 md:px-8 pb-2">
        <div className="max-w-4xl mx-auto w-full overflow-hidden rounded-full border border-fuchsia-300/20 bg-gradient-to-l from-violet-950/95 via-[#241044] to-fuchsia-950/90 shadow-lg">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="shrink-0 rounded-full bg-amber-300/15 px-2 py-1 text-[9px] font-bold text-amber-200">مباشر</span>
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="room-ticker-track flex w-max items-center gap-10">
                {(roomTickerItems.length ? roomTickerItems : [{ id: 'welcome', text: `🌙 أهلاً بيكم في ${room.name || 'غرفة سهرة'} — نورتوا الغرفة` }]).map((item, index) => (
                  <span key={item.id || index} className="whitespace-nowrap text-[10px] text-white/90">{item.text}</span>
                ))}
              </div>
            </div>
            <Megaphone size={13} className="shrink-0 text-fuchsia-200" />
          </div>
        </div>
      </div>

      {/* mic seats */}
      <div className="relative shrink-0 px-3 md:px-8 pb-2">
        <div className="max-w-4xl mx-auto w-full">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] text-white/35 flex items-center gap-1">
              <Mic size={11} className="text-violet-300" /> المنصة الصوتية
            </span>
            {canManage && (
              <span className="text-[9.5px] text-amber-200/70 flex items-center gap-1">
                <Settings2 size={10} /> اضغط على أي عضو لإدارته
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-x-2 gap-y-4 sahra-seat-grid">
            {seats.map((s) =>
              s.empty ? (
                <div key={s.key} className="text-center">
                  <div className="mx-auto w-[4.2rem] h-[4.2rem] rounded-full border border-white/20 bg-black/35 backdrop-blur-md grid place-items-center shadow-lg sahra-seat-empty">
                    <Armchair size={27} className="text-white/80" />
                  </div>
                  <p className="text-[10px] text-white/65 mt-1.5">No.{Number(String(s.key).replace('e','')) + 1}</p>
                </div>
              ) : (
                <button
                  key={s.key}
                  onClick={() => canManage && s.userId !== user.id && setSeatSheet(s)}
                  className={`text-center sahra-seat ${canManage && s.userId !== user.id ? 'press' : 'cursor-default'}`}
                >
                  <div className="relative mx-auto w-[4.2rem] h-[4.2rem]">
                    <div
                      className={`w-full h-full rounded-full overflow-hidden grid place-items-center border-2 shadow-xl backdrop-blur-md ${
                        s.host
                          ? 'border-amber-300/80 bg-amber-400/[0.20] animate-pulse-ring sahra-seat-host'
                          : 'border-white/25 bg-white/[0.12] sahra-seat-member'
                      }`}
                    >
                      {s.avatar ? (
                        <img src={s.avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-lg font-bold">{initialsOf(s.name)}</span>
                      )}
                    </div>
                    {s.host && (
                      <span className="absolute -top-1.5 right-1/2 translate-x-1/2 text-amber-300">
                        <Crown size={14} fill="currentColor" />
                      </span>
                    )}
                    <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full bg-[#120c22] border border-white/10 grid place-items-center">
                      {s.userId && mutedIds.includes(s.userId) ? (
                        <VolumeX size={10} className="text-rose-300" />
                      ) : (
                        <Mic size={10} className={s.host ? 'text-amber-300' : 'text-emerald-300'} />
                      )}
                    </span>
                  </div>
                  <p className="text-[10px] text-white/80 truncate mt-1.5 px-0.5 font-semibold">{s.name}</p>
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* room host spotlight */}
      <div className="relative z-10 shrink-0 px-3 md:px-8 pb-2">
        <div className="max-w-4xl mx-auto sahra-host-card rounded-2xl px-4 py-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-amber-300/15 border border-amber-300/35 grid place-items-center shrink-0">
            <Crown size={21} className="text-amber-200" />
          </div>
          <div className="min-w-0 flex-1 text-right">
            <p className="text-[10px] text-cyan-200/90 mb-0.5">مضيف الغرفة</p>
            <p className="font-display text-sm font-bold truncate">{room.hostName || 'مضيف سهرة'}</p>
            <p className="text-[10px] text-white/55 truncate">{room.topic || room.notice || 'نورتوا غرفة سهرة 🌙'}</p>
          </div>
          <div className="text-center shrink-0">
            <p className="text-base font-bold text-amber-200 tabular-nums">{listeners.length}</p>
            <p className="text-[9px] text-white/45">متصل</p>
          </div>
        </div>
      </div>

      {/* automatic room bot status */}
      <div className="relative z-10 shrink-0 px-3 md:px-8 pb-1">
        <div className="max-w-4xl mx-auto w-full flex items-center gap-2 rounded-xl bg-violet-500/[.07] border border-violet-300/15 px-3 py-2">
          <Bot size={14} className="text-violet-200"/>
          <span className="flex-1 text-[10px] text-white/55">{botAvailable && botConfig.features.autoReply ? 'روبوت سهرة يرد تلقائيًا عند تأخر رد الأعضاء' : 'الرد التلقائي متوقف'}</span>
          <button onClick={() => { try { const next = setRoomBotConfig(id, { features: { ...botConfig.features, autoReply: !botConfig.features.autoReply } }); setBotConfig(next) } catch (e) { setErr(e.message || 'تعذر تحديث إعداد الروبوت') } }} className="text-[10px] rounded-full px-2.5 py-1 bg-white/10 border border-white/10">
            {botConfig.features.autoReply ? 'إيقاف' : 'تشغيل'}
          </button>
        </div>
      </div>

      {/* chat */}
      <div ref={scrollRef} className="relative flex-1 min-h-0 overflow-y-auto px-3 md:px-8">
        <div className="max-w-4xl mx-auto w-full py-2 space-y-3">
          {msgLoading ? (
            <p className="text-center text-xs text-white/30 py-6">جارٍ تحميل الرسائل…</p>
          ) : messages.length === 0 ? (
            <div className="text-center py-10">
              <div className="w-14 h-14 mx-auto rounded-full bg-violet-500/[0.15] grid place-items-center mb-3">
                <Radio size={22} className="text-violet-300" />
              </div>
              <p className="text-sm text-white/50">لا رسائل بعد — كن أول من يتكلم</p>
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.userId === user?.id
              if (m.hidden) {
                return (
                  <div key={m.id} className="flex justify-center">
                    <span className="text-[10.5px] text-white/25 line-through">رسالة حُذفت بواسطة الإدارة</span>
                  </div>
                )
              }
              if (m.kind === 'gift') {
                return (
                  <div key={m.id} className="flex justify-center">
                    <div className="flex items-center gap-2 rounded-full bg-amber-400/[0.12] border border-amber-300/25 px-4 py-2 text-xs text-amber-100">
                      <span className="text-lg">{m.giftEmoji || '🎁'}</span>
                      <span className="font-semibold">{m.userName}</span>
                      <span className="opacity-70">أرسل {m.giftName || 'هدية'}</span>
                      {canManage && (
                        <button onClick={() => deleteMessage(m)} className="opacity-50 hover:opacity-100">
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              }
              return (
                <div key={m.id} className={`flex gap-2 ${mine ? 'justify-start' : 'justify-end'}`}>
                  <div className="w-8 h-8 rounded-full overflow-hidden bg-violet-500/30 grid place-items-center text-[11px] font-bold shrink-0 self-start mt-4">
                    {m.isBot ? <Bot size={16} className="text-violet-200" /> : m.avatarUrl ? (
                      <img src={m.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      initialsOf(m.userName)
                    )}
                  </div>
                  <div className={`max-w-[76%] flex flex-col ${mine ? 'items-start' : 'items-end'}`}>
                    <div className="flex items-center gap-1.5 mb-1 px-1">
                      <span className="text-[10px] text-white/45">{m.userName}</span>
                      {m.role === 'agent' && (
                        <span className="text-[8.5px] rounded-full bg-violet-500/25 text-violet-200 px-1.5">وكيل</span>
                      )}
                      {m.isBot && (
                        <span className="text-[8.5px] rounded-full bg-violet-500/25 text-violet-200 px-1.5">روبوت سهرة</span>
                      )}
                      {m.role === 'owner' && (
                        <span className="text-[8.5px] rounded-full bg-amber-400/20 text-amber-200 px-1.5">المالك</span>
                      )}
                      <span className="text-[9px] text-white/25">{clockOf(m.createdAt)}</span>
                    </div>
                    <div
                      className={`rounded-3xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                        m.isBot ? 'bg-violet-500/15 border border-violet-300/20 rounded-tl-sm text-violet-50' : mine
                          ? 'bg-gradient-to-br from-violet-500/85 to-fuchsia-600/70 rounded-tr-sm text-white'
                          : 'bg-white/[0.07] border border-white/[0.06] rounded-tl-sm text-white/90'
                      }`}
                    >
                      {m.kind === 'voice' && m.audioUrl ? (
                        <VoiceBubble url={m.audioUrl} mine={mine} />
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      )}
                    </div>
                    {canManage && (
                      <button
                        onClick={() => deleteMessage(m)}
                        className="text-[9px] text-white/20 hover:text-rose-300 mt-1 px-1 flex items-center gap-1"
                      >
                        <Trash2 size={9} /> حذف
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Icon toolbar inspired by the supplied room reference */}
      <div className="relative shrink-0 px-3 md:px-8 pb-3 pt-2 border-t border-white/[0.06] bg-[#10091d]/80">
        <div className="max-w-4xl mx-auto grid grid-cols-4 gap-2">
          <button onClick={() => setShowMembers(true)} className="press group rounded-2xl border border-violet-300/20 bg-gradient-to-b from-violet-500/20 to-violet-950/30 py-3 text-center shadow-lg shadow-violet-950/20">
            <span className="mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-xl bg-violet-400/15 text-violet-200 ring-1 ring-violet-300/20"><Users size={21}/></span>
            <span className="block text-[10px] font-bold text-white/85">الأعضاء</span>
            <span className="block text-[9px] text-white/40">{listeners.length} متصل</span>
          </button>
          <button onClick={() => { if (settings.giftEnabled) setShowGifts(true) }} disabled={!settings.giftEnabled} className="press rounded-2xl border border-amber-300/20 bg-gradient-to-b from-amber-400/15 to-amber-950/25 py-3 text-center disabled:opacity-35">
            <span className="mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-xl bg-amber-300/15 text-amber-200 ring-1 ring-amber-200/20"><Gift size={21}/></span>
            <span className="block text-[10px] font-bold text-white/85">الهدايا</span>
            <span className="block text-[9px] text-white/40">إرسال هدية</span>
          </button>
          <button onClick={() => setBotOpen(true)} className="press rounded-2xl border border-cyan-300/20 bg-gradient-to-b from-cyan-400/15 to-cyan-950/25 py-3 text-center">
            <span className="mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-xl bg-cyan-300/15 text-cyan-200 ring-1 ring-cyan-200/20"><Bot size={21}/></span>
            <span className="block text-[10px] font-bold text-white/85">مساعد سهرة</span>
            <span className="block text-[9px] text-white/40">مساعدة الغرفة</span>
          </button>
          <button onClick={() => setShowTools(true)} className="press rounded-2xl border border-fuchsia-300/20 bg-gradient-to-b from-fuchsia-500/20 to-violet-950/30 py-3 text-center">
            <span className="mx-auto mb-1.5 grid h-9 w-9 place-items-center rounded-xl bg-fuchsia-400/15 text-fuchsia-200 ring-1 ring-fuchsia-200/20"><Settings2 size={21}/></span>
            <span className="block text-[10px] font-bold text-white/85">أدوات الغرفة</span>
            <span className="block text-[9px] text-white/40">إعدادات وتحكم</span>
          </button>
        </div>
      </div>
      {showTools && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center" style={{ height: 'var(--visual-height, 100dvh)' }} onClick={() => setShowTools(false)}>
          <div className="w-full md:max-w-lg panel rounded-t-3xl md:rounded-3xl p-5 max-h-[82vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div><h3 className="font-display text-xl">أدوات الغرفة</h3><p className="text-[10px] text-white/40 mt-1">تحكم سريع في الغرفة ومقاعدها</p></div>
              <button onClick={() => setShowTools(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center"><X size={16}/></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => { setShowTools(false); setShowMembers(true) }} className="rounded-2xl border border-violet-300/20 bg-violet-500/10 p-4 text-right"><Users className="text-violet-200 mb-2"/><b className="block text-sm">الأعضاء</b><span className="text-[10px] text-white/45">{listeners.length} متصل</span></button>
              <button onClick={() => { setShowTools(false); openEdit() }} disabled={!canConfigure} className="rounded-2xl border border-amber-300/20 bg-amber-400/10 p-4 text-right disabled:opacity-40"><Settings2 className="text-amber-200 mb-2"/><b className="block text-sm">إعدادات الغرفة والمقاعد</b><span className="text-[10px] text-white/45">الاسم والإعلان والسعة</span></button>
              <button onClick={() => { setShowTools(false); setShowGifts(true) }} disabled={!settings.giftEnabled} className="rounded-2xl border border-amber-300/20 bg-amber-400/10 p-4 text-right disabled:opacity-40"><Gift className="text-amber-200 mb-2"/><b className="block text-sm">الهدايا</b><span className="text-[10px] text-white/45">إرسال الهدايا المتاحة</span></button>
              <button onClick={() => { setShowTools(false); setBotOpen(true) }} className="rounded-2xl border border-cyan-300/20 bg-cyan-500/10 p-4 text-right"><Bot className="text-cyan-200 mb-2"/><b className="block text-sm">مساعد سهرة</b><span className="text-[10px] text-white/45">المساعدة والردود المحلية</span></button>
              {canManage && <button onClick={async () => { const ok = await patchRoom({ chatLocked: !room.chatLocked }); if (ok) setShowTools(false) }} disabled={saving} className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-right"><VolumeX className="text-violet-200 mb-2"/><b className="block text-sm">{room.chatLocked ? 'فتح الكتابة للجميع' : 'قفل الكتابة'}</b><span className="text-[10px] text-white/45">التحكم في الدردشة</span></button>}
              {canManage && <button onClick={async () => { const ok = await patchRoom({ luckyNumberEnabled: !room.luckyNumberEnabled }); if (ok) setShowTools(false) }} disabled={saving} className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-right"><span className="text-2xl block mb-1">🎲</span><b className="block text-sm">رقم الحظ</b><span className="text-[10px] text-white/45">{room.luckyNumberEnabled ? 'مفعّل — اضغط للإيقاف' : 'متوقف — اضغط للتفعيل'}</span></button>}
              {canManage && <button onClick={async () => { const ok = await patchRoom({ freeMode: !room.freeMode }); if (ok) setShowTools(false) }} disabled={saving} className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-right"><span className="text-2xl block mb-1">🪑</span><b className="block text-sm">الوضع المجاني</b><span className="text-[10px] text-white/45">{room.freeMode ? 'مفعّل — اضغط للإيقاف' : 'متوقف — اضغط للتفعيل'}</span></button>}
            </div>
            {canManage && <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <p className="text-xs font-bold mb-3">خلفية الغرفة</p>
              <div className="grid grid-cols-4 gap-2">
                {['#160d2b','#21113b','#101827','#2a1630'].map((color) => <button key={color} onClick={async () => { const ok = await patchRoom({ backgroundColor: color, backgroundUrl: '', coverUrl: '' }); if (ok) setShowTools(false) }} className="h-10 rounded-xl border border-white/20" style={{ backgroundColor: color }} aria-label={'اختيار الخلفية '+color}/>)}
              </div>
              <p className="text-[9px] text-white/35 mt-2">يتم حفظ الخلفية للغرفة وتظهر للأعضاء.</p>
            </div>}
          </div>
        </div>
      )}

      {/* quick room actions inspired by the reference room UI */}
      <div className="relative z-20 shrink-0 px-3 pt-2 pb-1 border-t border-white/10 bg-[#090611]/90 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto grid grid-cols-4 gap-2">
          <button onClick={() => setShowGifts(true)} className="press rounded-2xl border border-amber-300/25 bg-gradient-to-b from-amber-400/20 to-amber-900/20 py-2.5 grid place-items-center gap-1 text-amber-100"><GiftIcon size={22}/><span className="text-[10px] font-bold">الهدايا</span></button>
          <button onClick={() => setShowTools(true)} className="press rounded-2xl border border-cyan-300/25 bg-gradient-to-b from-cyan-400/15 to-blue-900/20 py-2.5 grid place-items-center gap-1 text-cyan-100"><Gamepad2 size={22}/><span className="text-[10px] font-bold">الألعاب</span></button>
          <button onClick={() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); messageInputRef.current?.focus() }} className="press rounded-2xl border border-fuchsia-300/25 bg-gradient-to-b from-fuchsia-400/20 to-purple-900/20 py-2.5 grid place-items-center gap-1 text-fuchsia-100"><MessageCircle size={22}/><span className="text-[10px] font-bold">الدردشة</span></button>
          <button onClick={() => setShowMembers(true)} className="press rounded-2xl border border-violet-300/25 bg-gradient-to-b from-violet-400/20 to-indigo-900/20 py-2.5 grid place-items-center gap-1 text-violet-100"><Users size={22}/><span className="text-[10px] font-bold">الأعضاء</span></button>
        </div>
      </div>

      {/* composer */}
      <div className="relative shrink-0 px-3 md:px-8 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.6rem)] border-t border-white/[0.06] bg-[#0a0613]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto w-full">
          {err && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-rose-500/[0.15] border border-rose-400/25 px-3 py-2 text-[11px] text-rose-200">
              <span>{err}</span>
              <button onClick={() => setErr('')}>
                <X size={12} />
              </button>
            </div>
          )}

          {showEmoji && !banned && !recording && !isMuted && (
            <div className="mb-2 rounded-2xl panel p-2 grid grid-cols-6 gap-1">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => setText((t) => (t + ' ' + e).trim())}
                  className="text-xl py-1.5 rounded-xl hover:bg-white/10"
                >
                  {e}
                </button>
              ))}
            </div>
          )}

          {banned ? (
            <div className="text-center text-xs text-rose-300 bg-rose-500/10 rounded-2xl py-3">
              حسابك محظور من المشاركة — تواصل مع الإدارة
            </div>
          ) : isMuted ? (
            <div className="flex items-center gap-2 rounded-2xl bg-rose-500/[0.12] border border-rose-400/25 px-3.5 py-3">
              <VolumeX size={15} className="text-rose-300 shrink-0" />
              <p className="text-[11.5px] text-rose-100 flex-1">
                أنت مكتوم في هذه الغرفة بواسطة مالك الغرفة — لا يمكنك إرسال رسائل.
              </p>
              {canManage && (
                <button onClick={() => muteUser({ userId: user.id })} className="text-[10px] underline">
                  إلغاء الكتم
                </button>
              )}
            </div>
          ) : closed && !canManage ? (
            <div className="text-center text-xs text-white/45 bg-white/[0.05] rounded-2xl py-3">
              الغرفة مغلقة حالياً — لا يمكن إرسال رسائل
            </div>
          ) : room && room.chatLocked && !canManage ? (
            <div className="flex items-center gap-2 rounded-2xl bg-violet-500/[0.12] border border-violet-400/25 px-3.5 py-3">
              <VolumeX size={15} className="text-violet-200 shrink-0" />
              <p className="text-[11.5px] text-violet-100 flex-1">
                المضيف أغلق الكتابة العامة — يمكنك الاستماع فقط حتى يفتحها.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowGifts(true)}
                disabled={!settings.giftEnabled}
                className="press w-10 h-10 rounded-full bg-amber-400/[0.15] border border-amber-300/25 grid place-items-center text-amber-200 shrink-0 disabled:opacity-40"
                aria-label="هدية"
              >
                <Gift size={17} />
              </button>
              <button
                onClick={() => setShowEmoji((v) => !v)}
                className="press w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center text-white/60 shrink-0"
                aria-label="رموز"
              >
                <Smile size={17} />
              </button>

              {localMicOpen && <span className="text-[10px] text-rose-300 px-1 whitespace-nowrap">الميكروفون مفتوح محليًا</span>}
              <input
                ref={messageInputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendText()
                }}
                placeholder="اكتب رسالة…"
                className="field flex-1 !py-2.5 !rounded-full text-[13px]"
              />

              {localMicOpen ? (
                <button
                  onClick={toggleLocalMicrophone}
                  className="press w-10 h-10 rounded-full bg-rose-500 border border-rose-300/50 grid place-items-center shrink-0 animate-pulse"
                  aria-label="إغلاق الميكروفون"
                  title="الميكروفون مفتوح على هذا الجهاز — اضغط للإغلاق"
                >
                  <MicOff size={17} />
                </button>
              ) : text.trim() ? (
                <button
                  onClick={sendText}
                  disabled={sending}
                  className="press w-10 h-10 rounded-full btn-primary grid place-items-center shrink-0"
                  aria-label="إرسال"
                >
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              ) : (
                <button
                  onClick={toggleLocalMicrophone}
                  disabled={uploading}
                  className="press w-10 h-10 rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-600 grid place-items-center shrink-0 glow-violet"
                  aria-label="فتح الميكروفون"
                  title="اضغط لطلب إذن الميكروفون وفتحه، واضغط مرة أخرى لإغلاقه"
                >
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : <Mic size={17} />}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* room members sheet */}
      {showMembers && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center" style={{ height: 'var(--visual-height, 100dvh)' }} onClick={() => setShowMembers(false)}>
          <div className="w-full md:max-w-md panel rounded-t-3xl md:rounded-3xl p-5 max-h-[75vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl">أعضاء الغرفة ({listeners.length})</h3>
              <button onClick={() => setShowMembers(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center"><X size={16}/></button>
            </div>
            <div className="space-y-2">
              {listeners.map((member, index) => (
                <button key={member.id || member.userId || index} onClick={() => { setShowMembers(false); if (canManage && member.userId !== user.id) setSeatSheet({ ...member, name: member.name || 'عضو', avatar: member.avatar || '', host: member.userId === room.hostId }) }} className="w-full flex items-center gap-3 rounded-2xl bg-white/[0.05] border border-white/10 p-3 text-right">
                  <span className="w-9 h-9 rounded-full overflow-hidden bg-violet-500/25 grid place-items-center">{member.avatar ? <img src={member.avatar} alt="" className="w-full h-full object-cover"/> : initialsOf(member.name || 'عضو')}</span>
                  <span className="flex-1 text-sm">{member.name || 'عضو'}</span>
                  {member.userId === room.hostId && <Crown size={14} className="text-amber-300"/>}
                </button>
              ))}
              {listeners.length === 0 && <p className="text-center text-xs text-white/40 py-5">لا يوجد أعضاء متصلون حاليًا</p>}
            </div>
          </div>
        </div>
      )}

      {/* seat moderation sheet */}
      {seatSheet && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setSeatSheet(null)}
        >
          <div
            className="w-full md:max-w-sm panel rounded-t-3xl md:rounded-3xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <span className="w-11 h-11 rounded-full overflow-hidden bg-violet-500/30 grid place-items-center font-bold shrink-0">
                {seatSheet.avatar ? (
                  <img src={seatSheet.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  initialsOf(seatSheet.name)
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{seatSheet.name}</p>
                <p className="text-[10px] text-white/40">
                  {seatSheet.host ? 'مالك الغرفة' : mutedIds.includes(seatSheet.userId) ? 'مكتوم' : 'عضو في الغرفة'}
                </p>
              </div>
              <button onClick={() => setSeatSheet(null)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center">
                <X size={16} />
              </button>
            </div>

            {seatSheet.userId === room.hostId ? (
              <p className="text-[11px] text-white/35 text-center py-3">مالك الغرفة لا يمكن كتمه أو إخراجه.</p>
            ) : (
              <div className="space-y-2">
                <button
                  onClick={() => muteUser(seatSheet)}
                  disabled={saving}
                  className="press w-full flex items-center gap-2.5 rounded-2xl bg-white/[0.05] border border-white/10 px-4 py-3 text-[13px] font-bold"
                >
                  {mutedIds.includes(seatSheet.userId) ? (
                    <>
                      <Volume2 size={16} className="text-emerald-300" /> إلغاء الكتم
                    </>
                  ) : (
                    <>
                      <VolumeX size={16} className="text-amber-300" /> كتم في الغرفة
                    </>
                  )}
                </button>
                <button
                  onClick={() => kickUser(seatSheet)}
                  disabled={saving}
                  className="press w-full flex items-center gap-2.5 rounded-2xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-[13px] font-bold text-rose-200"
                >
                  <ShieldBan size={16} /> إخراج من الغرفة
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* edit room */}
      {showEdit && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setShowEdit(false)}
        >
          <div
            className="w-full md:max-w-md panel rounded-t-3xl md:rounded-3xl p-5 overflow-y-auto"
            style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl">تعديل الغرفة</h3>
              <button onClick={() => setShowEdit(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center">
                <X size={16} />
              </button>
            </div>

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">اسم الغرفة</label>
            <input
              className="field mb-3"
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              maxLength={40}
            />

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">الموضوع</label>
            <input
              className="field mb-3"
              value={edit.topic}
              onChange={(e) => setEdit({ ...edit, topic: e.target.value })}
              maxLength={80}
            />

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">الرمز</label>
            <div className="flex flex-wrap gap-2 mb-4">
              {ROOM_EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => setEdit({ ...edit, emoji: e })}
                  className={`w-11 h-11 rounded-2xl text-xl grid place-items-center border transition ${
                    edit.emoji === e ? 'bg-violet-500/25 border-violet-400/60' : 'bg-white/5 border-white/10'
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">إعلان الغرفة (يظهر لكل الحاضرين)</label>
            <textarea
              className="field mb-3 min-h-[70px]"
              value={edit.notice || ''}
              onChange={(e) => setEdit({ ...edit, notice: e.target.value })}
              placeholder="مثال: الغرفة للترحيب فقط — يرجى احترام الجميع"
              maxLength={160}
            />

            <label className="text-[11px] text-white/40 mb-1.5 block px-1">عدد المقاعد</label>
            <div className="flex gap-2 mb-4">
              {[10, 15, 20, 25].map((n) => (
                <button
                  key={n}
                  onClick={() => setEdit({ ...edit, seats: n })}
                  className={`press flex-1 rounded-2xl py-2.5 text-[13px] font-bold border transition ${
                    Number(edit.seats) === n
                      ? 'bg-violet-500/25 border-violet-400/60 text-white'
                      : 'bg-white/5 border-white/10 text-white/55'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>

            {mutedIds.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] text-white/40 mb-1.5 px-1">مكتومون في الغرفة</p>
                <div className="space-y-1.5">
                  {mutedIds.map((mid) => {
                    const live = listeners.find((l) => l.userId === mid)
                    return (
                      <div
                        key={mid}
                        className="flex items-center gap-2 rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2"
                      >
                        <VolumeX size={12} className="text-rose-300 shrink-0" />
                        <span className="text-[12px] flex-1 truncate">{(live && live.name) || 'مستخدم'}</span>
                        <button
                          onClick={() => muteUser({ userId: mid })}
                          className="text-[10px] text-emerald-300 font-bold"
                        >
                          إلغاء الكتم
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {kickedPeople.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] text-white/40 mb-1.5 px-1">مُخرجون من الغرفة</p>
                <div className="space-y-1.5">
                  {kickedPeople.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center gap-2 rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2"
                    >
                      <span className="text-[12px] flex-1 truncate">{p.name}</span>
                      <button
                        onClick={() => unkick(p.userId)}
                        className="text-[10px] text-emerald-300 font-bold"
                      >
                        السماح بالدخول
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={saveEdit} disabled={saving} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              حفظ التعديلات
            </button>
          </div>
        </div>
      )}

      {/* gifts */}
      {showGifts && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setShowGifts(false)}
        >
          <div
            className="w-full md:max-w-lg panel rounded-t-3xl md:rounded-3xl p-5 overflow-y-auto"
            style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-display text-xl">إرسال هدية</h3>
              <button onClick={() => setShowGifts(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-white/40 mb-4">
              رصيدك: <span className="text-amber-200 font-bold">{fmt(balance)}</span> عملة — تُخصم قيمة الهدية ويحصل
              المضيف على 60٪
            </p>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {gifts.map((g) => (
                <button
                  key={g.id}
                  onClick={() => sendGift(g)}
                  disabled={!!giftBusy}
                  className={`press rounded-2xl border p-3 text-center transition ${
                    balance >= (Number(g.price) || 0)
                      ? 'bg-white/5 border-white/10 hover:border-amber-300/50 hover:bg-amber-400/10'
                      : 'bg-white/[0.02] border-white/5 opacity-40'
                  }`}
                >
                  <div className="text-2xl mb-1">{g.emoji || '🎁'}</div>
                  <p className="text-[11px] font-semibold truncate">{g.name}</p>
                  <p className="text-[10px] text-amber-200 mt-0.5">{giftBusy === g.id ? '…' : fmt(g.price)}</p>
                </button>
              ))}
            </div>
            {gifts.length === 0 && (
              <p className="text-center text-xs text-white/30 py-6">لا توجد هدايا متاحة حالياً</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
