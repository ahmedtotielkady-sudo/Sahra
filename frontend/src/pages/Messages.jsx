import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, MessageSquare, Plus, Search, Send, Loader2, X, RefreshCw, Users,
} from 'lucide-react'
import { messaging } from '../lib/messaging'
import { social } from '../lib/social'
import { useAuthUser, initialsOf, clockOf, timeAgo } from '../hooks/useApp'

function safeMediaUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value, window.location.origin)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
  } catch {
    return ''
  }
}

function ChannelRow({ ch, onClick, onDelete }) {
  const title = ch.type === 'direct' ? ch.otherUser?.displayName || 'محادثة' : ch.name || 'مجموعة'
  const avatar = ch.otherUser?.avatarUrl || ''
  const preview = ch.lastMessage?.content || 'لا رسائل بعد'
  return (
    <button onClick={onClick} className="press w-full flex items-center gap-3 rounded-3xl panel p-3 text-right hover:border-violet-400/35">
      <span className="w-11 h-11 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-700 grid place-items-center text-sm font-bold shrink-0">
        {avatar ? <img src={avatar} alt="" className="w-full h-full object-cover" /> : initialsOf(title)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="text-[13.5px] font-bold truncate">{title}</span>
          {ch.type !== 'direct' && <Users size={11} className="text-violet-300 shrink-0" />}
        </span>
        <span className="block text-[11px] text-white/35 truncate mt-0.5">{preview}</span>
      </span>
      <span className="flex flex-col items-end gap-1 shrink-0">
        <span className="text-[9.5px] text-white/25">{timeAgo(ch.lastMessage?.createdAt || ch.createdAt)}</span>
        {ch.unreadCount > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-violet-500 text-white text-[10px] font-bold grid place-items-center">{ch.unreadCount > 99 ? '99+' : ch.unreadCount}</span>}
      </span>
      {onDelete && <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onDelete() }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); onDelete() } }} className="w-8 h-8 rounded-full bg-rose-500/10 text-rose-300 grid place-items-center text-xs" aria-label="إخفاء المحادثة">×</span>}
    </button>
  )
}

export default function Messages() {
  const { channelId } = useParams()
  const navigate = useNavigate()
  const user = useAuthUser()

  const [channels, setChannels] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  const [thread, setThread] = useState([])
  const [threadLoading, setThreadLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasOlder, setHasOlder] = useState(false)
  const olderRequestRef = useRef(0)
  const [refreshingThread, setRefreshingThread] = useState(false)
  const refreshRequestRef = useRef(0)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const sendLockRef = useRef(false)
  const scrollRef = useRef(null)
  const activeChannelRef = useRef(channelId)
  activeChannelRef.current = channelId
  const autoScrollRef = useRef(true)

  const [showNew, setShowNew] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [opening, setOpening] = useState('')
  const searchRequestRef = useRef(0)

  async function loadChannels() {
    setLoading(true)
    setErr('')
    try {
      const list = await messaging.getChannels()
      setChannels(list || [])
    } catch (e) {
      setErr(e.message || 'تعذر تحميل المحادثات')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadChannels()
  }, [user && user.id])

  // returning from a thread: refresh the list so a freshly started chat appears
  const firstListRun = useRef(true)
  useEffect(() => {
    if (channelId) return
    if (firstListRun.current) {
      firstListRun.current = false
      return
    }
    loadChannels()
  }, [channelId])

  async function refreshThread(id = channelId, quiet = false) {
    if (!id) return
    const requestId = ++refreshRequestRef.current
    if (quiet) setRefreshingThread(true)
    else setThreadLoading(true)
    setErr('')
    try {
      const list = await messaging.getMessages(id, { limit: 60 })
      if (requestId === refreshRequestRef.current && id === activeChannelRef.current) setThread(list || [])
      if (import.meta.env.VITE_SAHRA_LOCAL === 'true') await messaging.markRead(id)
    } catch (e) {
      if (requestId === refreshRequestRef.current && id === activeChannelRef.current) setErr(e.message || 'تعذر تحميل الرسائل')
    } finally {
      if (requestId === refreshRequestRef.current) {
        if (quiet) setRefreshingThread(false)
        else setThreadLoading(false)
      }
    }
  }

  useEffect(() => {
    refreshRequestRef.current += 1
    setRefreshingThread(false)
    if (!channelId) return
    let alive = true
    olderRequestRef.current += 1
    setThread([])
    setHasOlder(false)
    setThreadLoading(true)
    ;(async () => {
      try {
        const list = await messaging.getMessages(channelId, { limit: 60 })
        if (alive) {
          // Merge history with messages that may have arrived through the local
          // subscription while the initial history request was still running.
          setHasOlder((list || []).length >= 60)
          setThread((current) => {
            const byId = new Map()
            for (const message of [...(list || []), ...current]) {
              if (message?.id) byId.set(message.id, message)
            }
            return [...byId.values()].sort((a, b) =>
              String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
            )
          })
          if (import.meta.env.VITE_SAHRA_LOCAL === 'true') await messaging.markRead(channelId)
        }
      } catch (e) {
        if (alive) setErr(e.message || 'تعذر تحميل الرسائل')
      } finally {
        if (alive) setThreadLoading(false)
      }
    })()

    let sub
    try {
      sub = messaging.onMessage(channelId, (msg) => {
        setThread((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
        if (import.meta.env.VITE_SAHRA_LOCAL === 'true') {
          messaging.markRead(channelId).catch(() => {})
        }
      })
    } catch (e) {
      /* realtime unavailable */
    }
    return () => {
      alive = false
      if (sub && sub.unsubscribe) sub.unsubscribe()
    }
  }, [channelId])

  useEffect(() => {
    const el = scrollRef.current
    if (el && autoScrollRef.current) el.scrollTop = el.scrollHeight
  }, [thread.length])

  async function loadOlderMessages() {
    if (loadingOlder || !hasOlder || !thread.length || !channelId) return
    const firstMessage = thread[0]
    if (!firstMessage?.createdAt) return
    const requestId = ++olderRequestRef.current
    const requestedChannelId = channelId
    setLoadingOlder(true)
    const el = scrollRef.current
    const previousHeight = el?.scrollHeight || 0
    try {
      const older = await messaging.getMessages(requestedChannelId, { limit: 60, before: firstMessage.createdAt })
      if (requestId !== olderRequestRef.current || requestedChannelId !== activeChannelRef.current) return
      setHasOlder((older || []).length >= 60)
      if (older?.length) {
        setThread((current) => {
          const known = new Set(current.map((message) => message.id))
          return [...older.filter((message) => !known.has(message.id)), ...current]
        })
        requestAnimationFrame(() => {
          if (requestId !== olderRequestRef.current || requestedChannelId !== activeChannelRef.current) return
          const currentEl = scrollRef.current
          if (currentEl) currentEl.scrollTop += currentEl.scrollHeight - previousHeight
        })
      }
    } catch (e) {
      if (requestId === olderRequestRef.current && requestedChannelId === activeChannelRef.current) {
        setErr(e.message || 'تعذر تحميل الرسائل الأقدم')
      }
    } finally {
      if (requestId === olderRequestRef.current) setLoadingOlder(false)
    }
  }

  async function search(q) {
    setQuery(q)
    const requestId = ++searchRequestRef.current
    const clean = q.trim()
    if (clean.length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    try {
      const list = await social.searchUsers(clean)
      if (requestId === searchRequestRef.current) {
        setResults((list || []).filter((u) => u.id !== user?.id).slice(0, 12))
      }
    } catch (e) {
      if (requestId === searchRequestRef.current) setResults([])
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false)
    }
  }

  async function openDM(otherId) {
    setOpening(otherId)
    setErr('')
    try {
      const ch = await messaging.createDM(otherId)
      setShowNew(false)
      setQuery('')
      setResults([])
      if (ch && ch.id) navigate('/messages/' + ch.id)
    } catch (e) {
      setErr(e.message || 'تعذر بدء المحادثة')
    } finally {
      setOpening('')
    }
  }

  async function send() {
    const body = text.trim()
    if (!body || body.length > 2000 || sending || sendLockRef.current) return
    sendLockRef.current = true
    setSending(true)
    setErr('')
    try {
      await messaging.send(channelId, { text: body })
      // Clear only the text that was sent; keep anything typed while sending.
      setText((current) => current === body ? '' : current)
    } catch (e) {
      setErr(e.message || 'تعذر إرسال الرسالة')
    } finally {
      sendLockRef.current = false
      setSending(false)
    }
  }

  const activeChannel = channels.find((c) => c.id === channelId)
  const activeTitle = activeChannel
    ? activeChannel.type === 'direct'
      ? activeChannel.otherUser?.displayName || 'محادثة'
      : activeChannel.name || 'مجموعة'
    : 'محادثة'

  if (channelId) {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <header className="shrink-0 px-3 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2 border-b border-white/[0.06]">
          <div className="max-w-3xl mx-auto w-full flex items-center gap-2.5">
            <button
              onClick={() => navigate('/messages')}
              className="press w-9 h-9 rounded-full bg-white/[0.07] border border-white/10 grid place-items-center shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight size={17} />
            </button>
            <span className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-700 grid place-items-center text-xs font-bold shrink-0">
              {activeChannel?.otherUser?.avatarUrl
                ? <img src={activeChannel.otherUser.avatarUrl} alt="" className="w-full h-full object-cover" />
                : initialsOf(activeTitle)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] truncate">{activeTitle}</p>
              <p className="text-[10px] text-white/35">محادثة خاصة · رسائل نصية</p>
            </div>
            <button onClick={() => refreshThread(channelId, true)} disabled={refreshingThread} className="press w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center shrink-0 disabled:opacity-40" aria-label="تحديث الرسائل" title="تحديث الرسائل">
              <RefreshCw size={14} className={refreshingThread ? 'text-violet-300 animate-spin' : 'text-white/50'} />
            </button>
          </div>
        </header>

        <div
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current
            if (el) autoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96
          }}
          className="flex-1 min-h-0 overflow-y-auto px-3 md:px-8"
        >
          <div className="max-w-3xl mx-auto w-full py-3 space-y-2.5">
            {!threadLoading && hasOlder && (
              <div className="flex justify-center pb-1">
                <button
                  onClick={loadOlderMessages}
                  disabled={loadingOlder}
                  className="press rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-[11px] text-violet-200 disabled:opacity-50"
                >
                  {loadingOlder ? 'جارٍ تحميل الرسائل الأقدم…' : 'عرض رسائل أقدم'}
                </button>
              </div>
            )}
            {threadLoading ? (
              <p className="text-center text-xs text-white/30 py-6">جارٍ التحميل…</p>
            ) : thread.length === 0 ? (
              <div className="text-center py-10">
                <div className="w-14 h-14 mx-auto rounded-full bg-violet-500/15 grid place-items-center mb-3">
                  <MessageSquare size={22} className="text-violet-300" />
                </div>
                <p className="text-sm text-white/45">ابدأ المحادثة بأول رسالة</p>
              </div>
            ) : (
              thread.map((m) => {
                const mine = m.senderId === user?.id
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                    <div className={`max-w-[80%] ${mine ? 'items-start' : 'items-end'} flex flex-col`}>
                      <div
                        className={`rounded-3xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                          mine
                            ? 'bg-gradient-to-br from-violet-500/85 to-fuchsia-600/70 rounded-tr-sm'
                            : 'bg-white/[0.07] border border-white/[0.06] rounded-tl-sm text-white/90'
                        }`}
                      >
                        {m.type === 'image' && safeMediaUrl(m.metadata?.imageUrl) ? (
                          <a href={safeMediaUrl(m.metadata.imageUrl)} target="_blank" rel="noopener noreferrer" className="block">
                            <img src={safeMediaUrl(m.metadata.imageUrl)} alt="صورة مرسلة" loading="lazy" className="max-h-64 max-w-full rounded-2xl object-contain" />
                          </a>
                        ) : m.type === 'audio' && safeMediaUrl(m.metadata?.audioUrl) ? (
                          <audio controls preload="none" src={safeMediaUrl(m.metadata.audioUrl)} className="max-w-full" />
                        ) : m.type === 'file' && safeMediaUrl(m.metadata?.fileUrl) ? (
                          <a href={safeMediaUrl(m.metadata.fileUrl)} target="_blank" rel="noopener noreferrer" className="underline break-all">
                            {m.metadata?.fileName || 'فتح الملف'}
                          </a>
                        ) : (
                          <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        )}
                      </div>
                      <span className="text-[9px] text-white/25 mt-1 px-1">{clockOf(m.createdAt)}</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-white/[0.06] px-3 md:px-8 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.6rem)]">
          <div className="max-w-3xl mx-auto w-full">
            {err && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-rose-500/[0.15] border border-rose-400/25 px-3 py-2 text-[11px] text-rose-200">
                <span>{err}</span>
                <button onClick={() => setErr('')}>
                  <X size={12} />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') send()
                }}
                placeholder="اكتب رسالة…"
                className="field flex-1 !py-2.5 !rounded-full text-[13px]"
              />
              <button
                onClick={send}
                disabled={sending || !text.trim()}
                className="press w-10 h-10 rounded-full btn-primary grid place-items-center shrink-0 disabled:opacity-40"
                aria-label="إرسال"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-28 md:pb-10">
      <div className="max-w-3xl mx-auto w-full">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="font-display text-2xl md:text-3xl flex items-center gap-2">
              <MessageSquare size={21} className="text-violet-300" />
              الرسائل
            </h1>
            <p className="text-[11px] text-white/35 mt-0.5">محادثات خاصة بين المستخدمين والوكلاء</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={loadChannels}
              className="press w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center"
              aria-label="تحديث"
            >
              <RefreshCw size={15} className="text-white/60" />
            </button>
            <button
              onClick={() => setShowNew(true)}
              className="press flex items-center gap-1.5 rounded-full btn-primary px-3 py-2 text-[11px]"
            >
              <Plus size={14} /> محادثة
            </button>
          </div>
        </div>

        {err && (
          <div className="mb-3 rounded-2xl bg-rose-500/[0.15] border border-rose-400/25 px-3 py-2 text-[11px] text-rose-200">
            {err}
          </div>
        )}

        {loading ? (
          <div className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[70px] rounded-3xl shimmer" />
            ))}
          </div>
        ) : channels.length === 0 ? (
          <div className="rounded-3xl panel p-10 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-violet-500/[0.15] grid place-items-center mb-4">
              <MessageSquare size={26} className="text-violet-300" />
            </div>
            <p className="font-display text-lg mb-1">لا محادثات بعد</p>
            <p className="text-sm text-white/40 mb-4">ابدأ محادثة خاصة مع أي مستخدم أو وكيل في التطبيق.</p>
            <button onClick={() => setShowNew(true)} className="btn-primary px-5 py-2.5 text-sm">
              بدء محادثة
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {channels.map((ch) => (
              <ChannelRow
                key={ch.id}
                ch={ch}
                onClick={() => navigate('/messages/' + ch.id)}
                onDelete={import.meta.env.VITE_SAHRA_LOCAL === 'true' ? async () => {
                  if (!window.confirm('إخفاء هذه المحادثة من قائمتك؟')) return
                  try {
                    await messaging.deleteChannel(ch.id)
                    setChannels((prev) => prev.filter((item) => item.id !== ch.id))
                  } catch (e) { setErr(e.message || 'تعذر إخفاء المحادثة') }
                } : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {showNew && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setShowNew(false)}
        >
          <div
            className="w-full md:max-w-md panel rounded-t-3xl md:rounded-3xl p-5 overflow-y-auto"
            style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-xl">محادثة جديدة</h3>
              <button onClick={() => setShowNew(false)} className="w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center">
                <X size={16} />
              </button>
            </div>

            <div className="relative mb-3">
              <Search size={16} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/30" />
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="ابحث باسم المستخدم…"
                className="field pe-4 ps-11"
                autoFocus
              />
            </div>

            {searching ? (
              <p className="text-center text-xs text-white/30 py-4">جارٍ البحث…</p>
            ) : results.length === 0 ? (
              <p className="text-center text-[11px] text-white/30 py-4">
                {query.trim().length < 2 ? 'اكتب حرفين على الأقل للبحث' : 'لا نتائج'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {results.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => openDM(u.id)}
                    disabled={!!opening}
                    className="press w-full flex items-center gap-3 rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 text-right"
                  >
                    <span className="w-9 h-9 rounded-full overflow-hidden bg-violet-500/30 grid place-items-center text-[12px] font-bold shrink-0">
                      {u.avatarUrl ? (
                        <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        initialsOf(u.displayName)
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-bold truncate">{u.displayName || 'مستخدم'}</span>
                    </span>
                    {opening === u.id ? (
                      <Loader2 size={15} className="animate-spin text-violet-300" />
                    ) : (
                      <MessageSquare size={15} className="text-white/25" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
