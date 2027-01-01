import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Mic, MicOff, Send, Gift, X, Loader2, Play, Pause, Trash2, Radio,
  Crown, Square, MoreVertical, Smile, Fingerprint, LogOut, Link2, Check, Pencil, Users,
  ShieldBan, VolumeX, Volume2, Settings2, PlayCircle, UserX, Bot, Armchair, Gamepad2, MessageCircle, Gift as GiftIcon,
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
import { getAiControl, getRoomBotConfig, setRoomBotConfig, answerAppQuestion, isAiAvailable, isAutoReplyCandidate, speakLocal } from '../lib/sahra-ai'

const EMOJIS = ['😀', '😂', '🥰', '😍', '🔥', '👍', '❤️', '🌹', '🎉', '👑', '🎤', '🌙']
const ROOM_EMOJIS = ['🌙', '🎼', '🎧', '🎮', '💬', '👑', '🎤', '🔥', '🌸', '⚽']

function VoiceBubble({ url, mine }) {
  const ref = useRef(null)
  const [playing, setPlaying] = useState(false)

  function toggle() {
    if (!url || typeof url !== 'string') return
    if (!ref.current) {
      ref.current = new Audio(url)
      ref.current.preload = 'none'
      const player = ref.current
      player.onended = () => {
        if (ref.current === player) setPlaying(false)
      }
      player.onerror = () => {
        if (ref.current !== player) return
        setPlaying(false)
        ref.current = null
      }
    }
    if (playing) {
      ref.current.pause()
      ref.current.currentTime = 0
      setPlaying(false)
    } else {
      const player = ref.current
      player.play().then(() => {
        if (ref.current === player) setPlaying(true)
        else player.pause()
      }).catch(() => {
        player.pause()
        if (ref.current === player) {
          ref.current = null
          setPlaying(false)
        }
      })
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
  const presenceRef = useRef(null)
  const [text, setText] = useState('')
  const messageInputRef = useRef(null)
  const [sending, setSending] = useState(false)
  const textSendRef = useRef(false)
  const [recording, setRecording] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [showGifts, setShowGifts] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [showTools, setShowTools] = useState(false)
  const [showEmoji, setShowEmoji] = useState(false)
  const [giftBusy, setGiftBusy] = useState('')
  const giftSendRef = useRef(false)
  const [copied, setCopied] = useState(false)
  const [seatSheet, setSeatSheet] = useState(null)
  const [showEdit, setShowEdit] = useState(false)
  const [edit, setEdit] = useState({ name: '', topic: '', emoji: '🌙', seats: 10 })
  const [saving, setSaving] = useState(false)
  const roomSaveLockRef = useRef(false)
  const [botOpen, setBotOpen] = useState(false)
  const [botQuestion, setBotQuestion] = useState('')
  const [botAnswer, setBotAnswer] = useState('أهلاً بيك ❤️ أنا مساعد سهرة المحلي. اسألني عن استخدام التطبيق.')
  const [botVoice, setBotVoice] = useState(false)
  const [botConfig, setBotConfig] = useState(() => getRoomBotConfig(id))
  const aiControl = getAiControl()
  const botAvailable = isAiAvailable({ enabled: botConfig.enabled, emergencyStop: botConfig.emergencyStop })

  const recRef = useRef(null)
  const recordingStartRef = useRef(false)
  const voiceUploadRef = useRef(false)
  const localMicRef = useRef(null)
  const [localMicOpen, setLocalMicOpen] = useState(false)
  const [seatPrompt, setSeatPrompt] = useState(false)
  const [micBusy, setMicBusy] = useState(false)
  const micActionRef = useRef(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  useEffect(() => { setBotConfig(getRoomBotConfig(id)); setBotOpen(false) }, [id])
  useEffect(() => {
    if (!localMicOpen || !localMicRef.current) { setIsSpeaking(false); return }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return
    const context = new AudioContextClass()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    const source = context.createMediaStreamSource(localMicRef.current)
    source.connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    let frame = 0
    let active = true
    const detect = () => {
      if (!active) return
      analyser.getByteTimeDomainData(samples)
      let energy = 0
      for (let i = 0; i < samples.length; i++) {
        const value = (samples[i] - 128) / 128
        energy += value * value
      }
      setIsSpeaking(Math.sqrt(energy / samples.length) > 0.035)
      frame = window.requestAnimationFrame(detect)
    }
    detect()
    return () => {
      active = false
      window.cancelAnimationFrame(frame)
      source.disconnect()
      analyser.disconnect()
      context.close().catch(() => {})
      setIsSpeaking(false)
    }
  }, [localMicOpen])

  const scrollRef = useRef(null)
  const autoReplyTimer = useRef(null)
  const lastAutoReplyId = useRef(null)
  const autoReplyInitialized = useRef(false)

  // Release room-scoped microphone and recorder resources whenever the room
  // changes or this screen unmounts; never carry an active mic into another room.
  useEffect(() => {
    setLocalMicOpen(false)
    setRecording(false)
    return () => {
      const stream = localMicRef.current
      localMicRef.current = null
      if (stream) stream.getTracks().forEach((track) => track.stop())
      presenceRef.current?.updateInfo({ onMicSeat: false }).catch(() => {})
      const active = recRef.current
      recRef.current = null
      if (active) {
        try { active.cancel() } catch {}
      }
    }
  }, [id, user && user.id, myName, profile && profile.avatarUrl])

  useEffect(() => {
    if (!user || !id) return
    let live
    let unsubscribeSync
    try {
      live = realtime.presence('sawti-room-' + id, {
        name: myName,
        avatar: profile?.avatarUrl || '',
        userId: user.id,
        onMicSeat: false,
      })
      presenceRef.current = live
      unsubscribeSync = live.onSync((users) => setListeners(users || []))
    } catch (e) {
      /* presence unavailable */
    }
    return () => {
      unsubscribeSync?.()
      if (live) live.leave()
      if (presenceRef.current === live) presenceRef.current = null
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
  // Keep async microphone permission requests aligned with the latest room rules.
  const micAccessRef = useRef(null)
  micAccessRef.current = { isMuted, isKicked, closed: !!closed, chatLocked: !!room?.chatLocked, canManage }

  // Immediately silence a live local microphone when room permissions change.
  // The seat may remain occupied, but mute/lock/kick must never leave audio enabled.
  useEffect(() => {
    if (!localMicRef.current) return
    if (!isMuted && !(closed && !canManage) && !(room && room.chatLocked && !canManage) && !isKicked) return
    localMicRef.current.getAudioTracks().forEach((track) => { track.enabled = false })
    setLocalMicOpen(false)
  }, [isMuted, closed, canManage, room && room.chatLocked, isKicked])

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

  // Count and render one microphone seat per account. Presence entries have
  // runtime-specific IDs, so the same account can otherwise consume multiple
  // seats if duplicate presence records are ever delivered.
  const seatedListeners = useMemo(() => {
    const byUserId = new Map()
    for (const listener of listeners) {
      if (!listener?.userId || !listener.name || !listener.onMicSeat) continue
      byUserId.set(listener.userId, listener)
    }
    return [...byUserId.values()]
  }, [listeners])

  const seats = useMemo(() => {
    const out = seatedListeners.map((l) => ({
      key: l.userId === room?.hostId ? 'host' : 'l' + l.userId,
      name: l.userId === room?.hostId ? (room.hostName || l.name || 'المضيف') : l.name,
      avatar: l.avatar || '',
      userId: l.userId,
      host: !!room && l.userId === room.hostId,
    }))
    const filled = out.slice(0, capacity)
    while (filled.length < capacity) filled.push({ key: 'e' + filled.length, empty: true })
    return filled
  }, [room && room.id, room && room.hostId, room && room.hostName, seatedListeners, capacity])

  // Re-read seat capacity and occupancy after the permission dialog resolves;
  // the room may have changed while the browser was waiting for the user.
  const micSeatStateRef = useRef(null)
  micSeatStateRef.current = {
    capacity,
    occupied: seatedListeners.length,
    alreadySeated: !!user && seatedListeners.some((listener) => listener.userId === user.id),
  }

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
    if (question.length > 1000) {
      setErr('السؤال أطول من الحد المسموح (1000 حرف)')
      return
    }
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
    if (!body || sending || textSendRef.current) return
    if (body.length > 2000) {
      fail('الرسالة أطول من الحد المسموح (2000 حرف)')
      return
    }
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
    textSendRef.current = true
    setSending(true)
    setErr('')
    try {
      await sendMessage({ kind: 'text', text: body })
      setText('')
      setShowEmoji(false)
    } catch (e) {
      fail(e.message || 'تعذر إرسال الرسالة')
    } finally {
      textSendRef.current = false
      setSending(false)
    }
  }

  async function toggleSeat() {
    if (micActionRef.current) return
    micActionRef.current = true
    setMicBusy(true)
    setErr('')
    let seatPresence = null
    try {
      // Leaving the seat must remain possible even if the user was muted
      // or the host locked the room after they joined.
      if (localMicRef.current) {
        const stream = localMicRef.current
        const seatPresence = presenceRef.current
        localMicRef.current = null
        stream.getTracks().forEach((track) => track.stop())
        setLocalMicOpen(false)
        if (seatPresence && presenceRef.current === seatPresence) {
          try { await seatPresence.updateInfo({ onMicSeat: false }) } catch (e) { console.warn('Could not update local seat:', e) }
        }
        return
      }
      if (isMuted) return fail('أنت مكتوم في هذه الغرفة')
      if (isKicked) return fail('تم إخراجك من الغرفة — لا يمكنك الصعود إلى المايك')
      if (closed && !canManage) return fail('الغرفة مغلقة — لا يمكنك الصعود إلى المايك')
      if (room && room.chatLocked && !canManage) return fail('المضيف أغلق الصوت في الغرفة')
      const occupiedSeats = seatedListeners.length
      if (occupiedSeats >= capacity) return fail('مقاعد المايك مكتملة حاليًا')
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('فتح الميكروفون غير مدعوم على هذا الجهاز. افتح التطبيق عبر اتصال آمن.')
      seatPresence = presenceRef.current
      if (!seatPresence) throw new Error('اتصال الغرفة غير جاهز. اخرج من الغرفة وادخل مرة أخرى.')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      // The permission prompt can outlive navigation or a room switch. Never
      // attach a late stream to a component whose room presence has changed.
      if (presenceRef.current !== seatPresence) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('تم تغيير الغرفة قبل اكتمال إذن الميكروفون. حاول مرة أخرى داخل الغرفة.')
      }
      const latestAccess = micAccessRef.current
      if (latestAccess?.isMuted || latestAccess?.isKicked ||
          (latestAccess?.closed && !latestAccess?.canManage) ||
          (latestAccess?.chatLocked && !latestAccess?.canManage)) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('تغيّرت صلاحيات الغرفة أثناء طلب إذن الميكروفون. لم يتم حجز المقعد.')
      }
      const latestSeatState = micSeatStateRef.current
      if (latestSeatState?.alreadySeated) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('أنت جالس بالفعل على مقعد مايك في هذه الغرفة.')
      }
      if (!latestSeatState || latestSeatState.occupied >= latestSeatState.capacity) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('اكتملت مقاعد المايك أثناء طلب الإذن. حاول مرة أخرى.')
      }
      localMicRef.current = stream
      stream.getAudioTracks().forEach((track) => {
        track.enabled = false
        track.onended = () => {
          if (localMicRef.current !== stream) return
          const remainingTracks = stream.getAudioTracks().filter((audioTrack) => audioTrack.readyState === 'live')
          if (remainingTracks.length > 0) return
          localMicRef.current = null
          stream.getTracks().forEach((streamTrack) => {
            if (streamTrack.readyState !== 'ended') streamTrack.stop()
          })
          setLocalMicOpen(false)
          if (presenceRef.current === seatPresence) {
            seatPresence.updateInfo({ onMicSeat: false }).catch(() => {})
          }
        }
      })
      setLocalMicOpen(false)
      await seatPresence.updateInfo({ onMicSeat: true })
    } catch (e) {
      const stream = localMicRef.current
      localMicRef.current = null
      if (stream) stream.getTracks().forEach((track) => track.stop())
      if (seatPresence && presenceRef.current === seatPresence) {
        try { await seatPresence.updateInfo({ onMicSeat: false }) } catch (updateError) {
          console.warn('Could not clear local seat after microphone failure:', updateError)
        }
      }
      setLocalMicOpen(false)
      const denied = e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError' || e?.name === 'SecurityError'
      fail(denied ? 'إذن الميكروفون مرفوض. اسمح لتطبيق سهرة باستخدام الميكروفون من إعدادات الهاتف ثم أعد المحاولة.' : (e?.message || 'تعذر تشغيل الميكروفون.'))
    } finally {
      micActionRef.current = false
      setMicBusy(false)
    }
  }

  function toggleMicAudio() {
    const stream = localMicRef.current
    if (!stream) return fail('اجلس على مقعد المايك أولاً من المنصة بالأعلى')
    const tracks = stream.getAudioTracks()
    const liveTracks = tracks.filter((track) => track.readyState === 'live')
    if (!liveTracks.length) {
      const seatPresence = presenceRef.current
      localMicRef.current = null
      tracks.forEach((track) => track.stop())
      setLocalMicOpen(false)
      if (seatPresence && presenceRef.current === seatPresence) {
        seatPresence.updateInfo({ onMicSeat: false }).catch(() => {})
      }
      return fail('انقطع اتصال الميكروفون. اصعد إلى المايك مرة أخرى.')
    }
    if (isMuted) return fail('أنت مكتوم في هذه الغرفة')
    if (isKicked) return fail('تم إخراجك من الغرفة — لا يمكنك فتح المايك')
    if (closed && !canManage) return fail('الغرفة مغلقة — لا يمكنك فتح المايك')
    if (room && room.chatLocked && !canManage) return fail('المضيف أغلق الصوت في الغرفة')
    const nextOpen = !liveTracks.every((track) => track.enabled)
    liveTracks.forEach((track) => { track.enabled = nextOpen })
    setLocalMicOpen(nextOpen)
    setErr('')
  }

  async function startRecording() {
    if (recordingStartRef.current || recRef.current || voiceUploadRef.current || uploading) return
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
    recordingStartRef.current = true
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
    } finally {
      recordingStartRef.current = false
    }
  }

  async function stopRecording(send) {
    if (voiceUploadRef.current) return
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
    voiceUploadRef.current = true
    setUploading(true)
    try {
      const { blob } = await rec.saveLocal()
      if (!blob || !blob.size) {
        fail('التسجيل فارغ؛ سجّل رسالة صوتية قبل الإرسال')
        return
      }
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
      if (isMuted) {
        fail('تم كتمك في الغرفة؛ لم تُرسل الرسالة الصوتية')
        return
      }
      if (closed && !canManage) {
        fail('الغرفة مغلقة؛ لم تُرسل الرسالة الصوتية')
        return
      }
      if (room && room.chatLocked && !canManage) {
        fail('المضيف أغلق الكتابة العامة؛ لم تُرسل الرسالة الصوتية')
        return
      }
      await sendMessage({ kind: 'voice', audioUrl, text: '🎙️ رسالة صوتية' })
    } catch (e) {
      fail('تعذر حفظ الرسالة الصوتية')
    } finally {
      voiceUploadRef.current = false
      setUploading(false)
    }
  }

  async function sendGift(gift) {
    if (!settings.giftEnabled) return
    if (giftSendRef.current) return
    if (!gift || gift.active === false) {
      fail('هذه الهدية غير متاحة حاليًا')
      return
    }
    const price = Number(gift.price)
    if (!Number.isFinite(price) || price <= 0) {
      fail('سعر الهدية غير صالح')
      return
    }
    if (balance < price) {
      fail('رصيد العملات غير كافٍ — اشحن محفظتك')
      return
    }
    giftSendRef.current = true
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
          giftPrice: price,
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
      giftSendRef.current = false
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
    if (roomSaveLockRef.current) return false
    roomSaveLockRef.current = true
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
      roomSaveLockRef.current = false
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
    if (roomSaveLockRef.current) return
    roomSaveLockRef.current = true
    setSaving(true)
    try {
      await db.deleteShared('rooms', id)
      setShowMenu(false)
      navigate('/')
    } catch (e) {
      fail(e.message || 'تعذر حذف الغرفة')
    } finally {
      roomSaveLockRef.current = false
      setSaving(false)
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
      className="sahra-room-scene flex-1 min-h-0 h-full flex flex-col relative overflow-hidden"
      style={room && (room.backgroundUrl || room.coverUrl || room.backgroundColor) ? { backgroundColor: room.backgroundColor || undefined, backgroundImage: room.backgroundUrl || room.coverUrl ? `linear-gradient(180deg, rgba(8,5,16,.58), rgba(8,5,16,.88)), url("${room.backgroundUrl || room.coverUrl}")` : undefined } : undefined}
    >
      <div className="pointer-events-none absolute inset-0 sahra-room-vignette" />

      <header className="relative shrink-0 px-3 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.25rem)] pb-1 z-20">
        <div className="max-w-4xl mx-auto w-full">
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

      {/* Room activity ticker — winner and gift announcements */}
      <div className="relative shrink-0 px-3 md:px-8 pb-2">
        <div className="max-w-4xl mx-auto w-full overflow-hidden rounded-full border border-fuchsia-300/20 bg-gradient-to-l from-violet-950/95 via-[#241044] to-fuchsia-950/90 shadow-lg">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="shrink-0 rounded-full bg-amber-300/15 px-2 py-1 text-[9px] font-bold text-amber-200">الفائزون</span>
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="room-ticker-track flex w-max items-center gap-10">
                {(roomTickerItems.length ? roomTickerItems : [{ id: 'welcome-winners', text: '🏆 تابعوا إعلانات الفوز والهدايا في سهرة' }]).map((item, index) => (
                  <span key={item.id || index} className="whitespace-nowrap text-[10px] text-white/90">{item.text}</span>
                ))}
              </div>
            </div>
            <Crown size={14} className="shrink-0 text-amber-200" />
          </div>
        </div>
      </div>

      {/* mic seats */}
      <div className="relative z-10 shrink-0 max-h-[46%] min-h-0 overflow-y-auto overscroll-contain px-3 md:px-8 pb-2">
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
          <div className="grid grid-cols-5 gap-x-1.5 gap-y-3 sahra-seat-grid">
            {seats.map((s) =>
              s.empty ? (
                <button key={s.key} onClick={() => setSeatPrompt(true)} className="text-center press" aria-label="طلب مايك أو الجلوس على المايك">
                  <div className="mx-auto w-[3.35rem] h-[3.35rem] rounded-full border border-white/25 bg-black/40 backdrop-blur-md grid place-items-center shadow-lg sahra-seat-empty">
                    <Armchair size={23} className="text-white/85" />
                  </div>
                  <p className="text-[10px] text-white/65 mt-1.5">No.{Number(String(s.key).replace('e','')) + 1}</p>
                </button>
              ) : (
                <button
                  key={s.key}
                  onClick={() => {
                    if (s.userId === user?.id) {
                      toggleSeat()
                      return
                    }
                    if (canManage) setSeatSheet(s)
                  }}
                  className={`text-center sahra-seat ${s.userId === user?.id || canManage ? 'press' : 'cursor-default'}`}
                  aria-label={s.userId === user?.id ? (localMicOpen ? 'النزول من المايك' : 'الجلوس على المايك') : s.name}
                >
                  <div className="relative mx-auto w-[3.35rem] h-[3.35rem]">
                    <div
                      className={`w-full h-full rounded-full overflow-hidden grid place-items-center border-2 shadow-xl backdrop-blur-md ${
                        s.host
                          ? `border-amber-300/80 bg-amber-400/[0.20] sahra-seat-host ${s.userId === user?.id && localMicOpen && isSpeaking ? 'animate-pulse-ring' : ''}`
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
                      ) : s.userId === user?.id ? (
                        localMicOpen ? <Mic size={10} className={isSpeaking ? 'text-emerald-300' : 'text-amber-300'} /> : <MicOff size={10} className="text-rose-400" />
                      ) : (
                        <MicOff size={10} className="text-white/45" />
                      )}
                    </span>
                  </div>
                  <p className="text-[9px] text-white/80 truncate mt-1 px-0.5 font-semibold">{s.name}</p>
                  {s.userId === user?.id && (
                    <p className={`text-[8px] mt-0.5 ${localMicOpen ? 'text-emerald-300' : 'text-white/40'}`}>
                      {localMicOpen ? 'على المايك · اضغط للنزول' : 'اضغط للجلوس على المايك'}
                    </p>
                  )}
                </button>
              )
            )}
          </div>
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
                    <div className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs text-amber-100 ${Number(m.giftPrice) >= 100000 ? 'animate-[pulse_1s_ease-in-out_infinite] bg-gradient-to-r from-amber-400/25 via-fuchsia-500/25 to-violet-500/25 border-amber-200/60 shadow-[0_0_30px_rgba(251,191,36,0.38)]' : Number(m.giftPrice) >= 50000 ? 'animate-pulse bg-violet-500/25 border-violet-200/60 shadow-[0_0_26px_rgba(139,92,246,0.34)]' : Number(m.giftPrice) >= 10000 ? 'animate-pulse bg-fuchsia-500/20 border-fuchsia-300/50 shadow-[0_0_22px_rgba(217,70,239,0.28)]' : Number(m.giftPrice) >= 1000 ? 'animate-pulse bg-amber-400/20 border-amber-200/40 shadow-[0_0_16px_rgba(251,191,36,0.2)]' : 'bg-amber-400/[0.12] border-amber-300/25'}`}>
                      <span className="text-xl drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]">{m.giftEmoji || '🎁'}</span>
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
              <button onClick={() => { try { const next = setRoomBotConfig(id, { enabled: !botConfig.enabled, features: { ...botConfig.features, autoReply: !botConfig.features.autoReply } }); setBotConfig(next) } catch (e) { setErr(e.message || 'تعذر تحديث إعداد الروبوت') } }} className="rounded-2xl border border-cyan-300/20 bg-cyan-500/10 p-4 text-right"><Bot className="text-cyan-200 mb-2"/><b className="block text-sm">روبوت سهرة</b><span className="text-[10px] text-white/45">{botConfig.enabled && botConfig.features.autoReply ? 'مفعّل — اضغط للإيقاف' : 'متوقف — اضغط للتفعيل'}</span></button>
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

      {/* composer */}
      <div className="relative shrink-0 px-2 md:px-8 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.35rem)] border-t border-white/[0.06] bg-[#0a0613]/80 backdrop-blur-xl">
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
                  onClick={() => setText((t) => (t + ' ' + e).trim().slice(0, 2000))}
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
                onClick={() => setShowTools(true)}
                className="press w-10 h-10 rounded-full bg-violet-500/20 border border-violet-300/30 grid place-items-center text-violet-100 shrink-0"
                aria-label="قائمة الغرفة"
                title="الأعضاء والمساعد وأدوات الغرفة"
              >
                <span className="grid grid-cols-2 gap-0.5"><i className="w-1.5 h-1.5 rounded-sm bg-current"/><i className="w-1.5 h-1.5 rounded-sm bg-current"/><i className="w-1.5 h-1.5 rounded-sm bg-current"/><i className="w-1.5 h-1.5 rounded-sm bg-current"/></span>
              </button>
              <button
                onClick={() => setShowGifts(true)}
                disabled={!settings.giftEnabled}
                className="press w-10 h-10 rounded-full bg-amber-400/[0.15] border border-amber-300/25 grid place-items-center text-amber-200 shrink-0 disabled:opacity-40"
                aria-label="هدية"
              >
                <Gift size={17} />
              </button>
              <button
                onClick={toggleMicAudio}
                disabled={micBusy || !localMicRef.current || isMuted || isKicked || (closed && !canManage) || (room && room.chatLocked && !canManage)}
                className={localMicOpen ? "press w-10 h-10 rounded-full border bg-emerald-500/20 border-emerald-400/50 text-emerald-300 grid place-items-center shrink-0" : "press w-10 h-10 rounded-full border bg-violet-500/20 border-violet-300/30 text-violet-100 grid place-items-center shrink-0"}
                aria-label={localMicOpen ? "إغلاق صوت الميكروفون" : "فتح صوت الميكروفون"}
                title={localMicOpen ? "إغلاق صوت الميكروفون" : "فتح صوت الميكروفون"}
              >
                {localMicOpen ? <Mic size={17} /> : <MicOff size={17} />}
              </button>
              <button
                onClick={() => setShowEmoji((v) => !v)}
                className="press w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center text-white/60 shrink-0"
                aria-label="رموز"
              >
                <Smile size={17} />
              </button>

              <input
                ref={messageInputRef}
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendText()
                }}
                placeholder="اكتب رسالة…"
                className="field flex-1 !py-2.5 !rounded-full text-[13px]"
              />

              <button
                onClick={sendText}
                disabled={sending || !text.trim()}
                className="press w-10 h-10 rounded-full btn-primary grid place-items-center shrink-0 disabled:opacity-40"
                aria-label="إرسال رسالة"
                title="إرسال رسالة نصية"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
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

      {/* local microphone seat prompt */}
      {seatPrompt && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center" style={{ height: 'var(--visual-height, 100dvh)' }} onClick={() => setSeatPrompt(false)}>
          <div className="w-full md:max-w-sm panel rounded-t-3xl md:rounded-3xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-3">
              <span className="w-11 h-11 rounded-full bg-violet-500/20 grid place-items-center"><Armchair size={21} className="text-violet-200" /></span>
              <div className="flex-1">
                <p className="font-bold">مقعد المنصة الصوتية</p>
                <p className="text-[10px] text-white/45">اختيار المقعد لا يفتح الصوت تلقائيًا</p>
              </div>
              <button onClick={() => setSeatPrompt(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center"><X size={16} /></button>
            </div>
            {canManage ? (
              <button onClick={() => { setSeatPrompt(false); toggleSeat() }} disabled={micBusy} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
                <Armchair size={16} /> جلوس على المايك
              </button>
            ) : (
              <button onClick={() => { setSeatPrompt(false); setErr('تم تسجيل طلب المايك محليًا على هذا الجهاز فقط؛ إرسال الطلب للمضيف يحتاج اتصالًا بين الأجهزة.') }} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
                <Mic size={16} /> طلب مايك
              </button>
            )}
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
