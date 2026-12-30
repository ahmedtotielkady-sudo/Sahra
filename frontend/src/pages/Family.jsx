import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Users, Send, ShieldCheck, UserPlus, UserMinus, Lock, ChevronDown, Settings2 } from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { subscribeLocal } from '../lib/local-store'
import { useAuthUser } from '../hooks/useApp'

function safeFamilyPhoto(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) return ''
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
  } catch {
    return ''
  }
}

function messageTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
}

export default function Family() {
  const user = useAuthUser()
  const navigate = useNavigate()
  const appOwner = auth.isAppOwner()
  const [families, setFamilies] = useState([])
  const [family, setFamily] = useState(null)
  const [messages, setMessages] = useState([])
  const [name, setName] = useState('')
  const [photo, setPhoto] = useState('')
  const [target, setTarget] = useState('')
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [showManage, setShowManage] = useState(false)
  const scrollRef = useRef(null)
  const sendLockRef = useRef(false)
  const createLockRef = useRef(false)
  const memberLockRef = useRef(false)
  const moderatorLockRef = useRef(false)
  const closeLockRef = useRef(false)

  async function load() {
    const rows = await db.selectShared('families', {}, { order: '-createdAt', limit: 200 })
    const nextFamilies = rows || []
    setFamilies(nextFamilies)
    setFamily(current => current ? nextFamilies.find(x => x.id === current.id) || null : current)
  }

  useEffect(() => { load().catch(e => setNotice(e.message)) }, [])
  useEffect(() => {
    if (!family) { setMessages([]); return }
    let alive = true
    let refreshVersion = 0
    const refresh = () => {
      const version = ++refreshVersion
      return db.selectShared('family_messages', { familyId: family.id }, { order: 'createdAt', limit: 250 })
        .then(rows => {
          if (alive && version === refreshVersion) setMessages(rows || [])
        }).catch(() => {})
    }
    refresh()
    // Local-mode event subscription updates this screen immediately when a
    // family message changes in this app runtime, without polling every 3s.
    const unsubscribe = subscribeLocal('family_messages', event => {
      if (event?.data?.familyId === family.id) refresh()
    })
    return () => { alive = false; unsubscribe() }
  }, [family?.id])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, family?.id])

  const role = family ? (appOwner ? 'app_owner' : family.ownerId === user?.id ? 'owner' : (family.moderatorIds || []).includes(user?.id) ? 'moderator' : (family.memberIds || []).includes(user?.id) ? 'member' : '') : ''
  const owner = role === 'owner' || role === 'app_owner'
  const manager = owner || role === 'moderator'
  const visibleFamilies = families.filter(f => appOwner || f.ownerId === user?.id || (f.memberIds || []).includes(user?.id))

  async function create() {
    const cleanName = name.trim()
    if (!cleanName || busy || createLockRef.current) return
    createLockRef.current = true
    setBusy(true)
    try {
      const row = await db.insertShared('families', { name: cleanName, photoUrl: safeFamilyPhoto(photo), ownerId: user.id, ownerName: user.displayName || 'مالك الأسرة', memberIds: [user.id], moderatorIds: [], closed: false })
      setName(''); setPhoto(''); await load(); setFamily(row); setNotice('تم إنشاء الأسرة')
    } catch (e) { setNotice(e.message || 'تعذر إنشاء الأسرة') } finally { createLockRef.current = false; setBusy(false) }
  }

  async function member(action) {
    const id = target.trim()
    if (!id || !family || id === family.ownerId || busy || memberLockRef.current || !['add', 'remove'].includes(action)) return
    const members = [...new Set(family.memberIds || [])]
    const mods = [...new Set(family.moderatorIds || [])]
    if (action === 'add') { if (!members.includes(id)) members.push(id) }
    else {
      if (!members.includes(id)) { setNotice('المستخدم ليس عضوًا'); return }
      if (mods.includes(id)) { setNotice('ألغِ إشراف العضو أولًا'); return }
      members.splice(members.indexOf(id), 1)
    }
    memberLockRef.current = true
    setBusy(true)
    try {
      const row = await db.updateShared('families', family.id, { memberIds: members })
      setFamily(row); setTarget(''); await load(); setNotice(action === 'add' ? 'تمت إضافة العضو' : 'تم طرد العضو')
    } catch (e) { setNotice(e.message || 'تعذر تعديل الأعضاء') } finally { memberLockRef.current = false; setBusy(false) }
  }

  async function moderator(action) {
    const id = target.trim()
    if (!id || !owner || busy || moderatorLockRef.current || !['add', 'remove'].includes(action)) return
    const mods = [...new Set(family.moderatorIds || [])]
    const members = family.memberIds || []
    if (action === 'add') {
      if (!members.includes(id)) { setNotice('أضف المستخدم للأسرة أولًا'); return }
      if (mods.length >= 5) { setNotice('الحد الأقصى خمسة مشرفين'); return }
      if (!mods.includes(id)) mods.push(id)
    } else {
      if (!mods.includes(id)) { setNotice('المستخدم ليس مشرفًا'); return }
      mods.splice(mods.indexOf(id), 1)
    }
    moderatorLockRef.current = true
    setBusy(true)
    try {
      const row = await db.updateShared('families', family.id, { moderatorIds: mods })
      setFamily(row); setTarget(''); await load(); setNotice(action === 'add' ? 'تم تعيين المشرف' : 'تم إلغاء صلاحية المشرف')
    } catch (e) { setNotice(e.message || 'تعذر تعديل المشرفين') } finally { moderatorLockRef.current = false; setBusy(false) }
  }

  async function send() {
    const clean = body.trim()
    if (!clean || clean.length > 2000 || !role || family.closed || busy || sendLockRef.current) return
    sendLockRef.current = true
    setBusy(true)
    try {
      await db.insertShared('family_messages', { familyId: family.id, userId: user.id, userName: user.displayName || 'عضو', body: clean, kind: 'text' })
      setBody('')
      const rows = await db.selectShared('family_messages', { familyId: family.id }, { order: 'createdAt', limit: 250 })
      setMessages(rows || [])
    } catch (e) { setNotice(e.message || 'تعذر إرسال الرسالة') } finally { sendLockRef.current = false; setBusy(false) }
  }

  async function toggleClosed() {
    if (!owner || !family || busy || closeLockRef.current) return
    closeLockRef.current = true
    setBusy(true)
    try {
      const row = await db.updateShared('families', family.id, { closed: !family.closed })
      setFamily(row); await load(); setNotice(row.closed ? 'تم إغلاق الأسرة' : 'تم فتح الأسرة')
    } catch (e) {
      setNotice(e.message || 'تعذر تغيير حالة الأسرة')
    } finally {
      closeLockRef.current = false
      setBusy(false)
    }
  }

  return (
    <main className="flex-1 min-h-0 flex flex-col app-bg">
      {!family ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-28">
          <div className="max-w-2xl mx-auto">
            <button onClick={() => navigate('/profile')} className="flex items-center gap-2 text-white/60 mb-4"><ArrowRight size={18}/> رجوع</button>
            <header className="rounded-3xl glass p-4 mb-4 flex items-center gap-3">
              <span className="w-12 h-12 rounded-2xl bg-violet-500/20 grid place-items-center"><Users className="text-amber-300" size={25}/></span>
              <div><h1 className="font-display text-xl">العائلات</h1><p className="text-xs text-white/45">محادثاتك الجماعية</p></div>
            </header>
            <section className="rounded-3xl glass p-4 mb-4">
              <h2 className="font-bold mb-3">إنشاء عائلة</h2>
              <input className="field w-full mb-2" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="اسم العائلة"/>
              <input className="field w-full mb-3" value={photo} maxLength={500} onChange={e => setPhoto(e.target.value)} placeholder="رابط صورة العائلة (اختياري)"/>
              <button disabled={busy || !name.trim()} onClick={create} className="btn-primary w-full py-3">إنشاء العائلة</button>
            </section>
            <div className="space-y-2">
              {visibleFamilies.map(f => (
                <button key={f.id} onClick={() => setFamily(f)} className="w-full rounded-2xl glass p-3 flex items-center gap-3 text-right">
                  <span className="w-12 h-12 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-700 grid place-items-center shrink-0">{safeFamilyPhoto(f.photoUrl) ? <img src={safeFamilyPhoto(f.photoUrl)} alt="" className="w-full h-full object-cover"/> : <Users size={20}/>}</span>
                  <span className="flex-1 min-w-0"><b className="block truncate">{f.name}</b><small className="block text-white/45 mt-1">{(f.memberIds || []).length} أعضاء · {f.closed ? 'مغلقة' : 'نشطة'}</small></span>
                  <ArrowRight size={16} className="text-white/30"/>
                </button>
              ))}
              {visibleFamilies.length === 0 && <p className="text-center text-sm text-white/40 py-8">لا توجد عائلات متاحة لك بعد. أنشئ عائلتك وابدأ المحادثة.</p>}
            </div>
          </div>
        </div>
      ) : (
        <>
          <header className="shrink-0 px-3 pt-[calc(env(safe-area-inset-top,0px)+0.55rem)] pb-3 border-b border-white/[0.07] bg-[#120b20]/95">
            <div className="flex items-center gap-2.5">
              <button onClick={() => setFamily(null)} className="w-9 h-9 rounded-full bg-white/[0.07] grid place-items-center"><ArrowRight size={18}/></button>
              <span className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-700 grid place-items-center shrink-0">{safeFamilyPhoto(family.photoUrl) ? <img src={safeFamilyPhoto(family.photoUrl)} alt="" className="w-full h-full object-cover"/> : <Users size={19}/>}</span>
              <div className="flex-1 min-w-0"><h1 className="font-bold text-sm truncate">{family.name}</h1><p className="text-[10px] text-white/45 truncate">{(family.memberIds || []).length} أعضاء · {role === 'owner' || role === 'app_owner' ? 'المالك' : role === 'moderator' ? 'مشرف' : 'عضو'}</p></div>
              {manager && <button onClick={() => setShowManage(v => !v)} className="w-9 h-9 rounded-full bg-white/[0.07] grid place-items-center" aria-label="إدارة العائلة"><Settings2 size={17}/></button>}
            </div>
          </header>

          {showManage && manager && (
            <section className="shrink-0 mx-3 mt-2 rounded-2xl glass p-3 max-h-44 overflow-y-auto">
              <div className="flex items-center justify-between mb-2"><b className="text-xs">إدارة العائلة</b><button onClick={() => setShowManage(false)} className="text-white/45"><ChevronDown size={17}/></button></div>
              <p className="text-[10px] text-white/55 mb-2">المالك: {family.ownerName} · المشرفون: {(family.moderatorIds || []).length}/5</p>
              <p className="text-[10px] text-white/45 mb-2 break-words">الأعضاء: {(family.memberIds || []).join('، ')}</p>
              <input className="field w-full mb-2" value={target} onChange={e => setTarget(e.target.value)} placeholder="ID المستخدم"/>
              <div className="grid grid-cols-2 gap-2">
                <button disabled={busy || !target.trim()} onClick={() => member('add')} className="btn-primary py-2 text-xs"><UserPlus size={14} className="inline"/> إضافة</button>
                <button disabled={busy || !target.trim()} onClick={() => member('remove')} className="btn-ghost py-2 text-xs"><UserMinus size={14} className="inline"/> طرد</button>
                {owner && <><button disabled={busy || !target.trim()} onClick={() => moderator('add')} className="btn-gold py-2 text-xs"><ShieldCheck size={14} className="inline"/> تعيين مشرف</button><button disabled={busy || !target.trim()} onClick={() => moderator('remove')} className="btn-ghost py-2 text-xs">إلغاء الإشراف</button></>}
              </div>
              {owner && <button onClick={toggleClosed} className="btn-ghost w-full py-2 mt-2 text-xs"><Lock size={14} className="inline"/> {family.closed ? 'فتح العائلة' : 'إغلاق العائلة'}</button>}
            </section>
          )}

          {!role ? <p className="m-3 rounded-xl bg-rose-500/10 p-3 text-sm">أنت لست عضوًا في هذه العائلة.</p> : (
            <>
              <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-3" style={{ backgroundImage: 'radial-gradient(circle at 20% 20%, rgba(139,92,246,.07), transparent 35%), radial-gradient(circle at 80% 70%, rgba(245,158,11,.04), transparent 35%)' }}>
                <div className="max-w-3xl mx-auto space-y-2">
                  {messages.length === 0 ? <div className="text-center py-12"><span className="w-14 h-14 mx-auto rounded-full bg-violet-500/15 grid place-items-center"><Users size={23} className="text-violet-200"/></span><p className="text-sm text-white/45 mt-3">ابدأوا أول محادثة في العائلة</p></div> : messages.map(m => {
                    const mine = m.userId === user?.id
                    return <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                      <article className={`max-w-[84%] min-w-[92px] rounded-2xl px-3 py-2 shadow-lg ${mine ? 'bg-gradient-to-br from-violet-600/90 to-fuchsia-700/80 rounded-tr-sm' : 'bg-[#241a32]/95 border border-white/[0.06] rounded-tl-sm'}`}>
                        {!mine && <p className="text-[10px] font-bold text-amber-200 mb-1">{m.userName || 'عضو'}</p>}
                        <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{m.body}</p>
                        <p className="text-[9px] text-white/50 text-left mt-1">{messageTime(m.createdAt)}</p>
                      </article>
                    </div>
                  })}
                </div>
              </div>
              <footer className="shrink-0 border-t border-white/[0.07] bg-[#100a1b]/95 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.65rem)]">
                {family.closed ? <p className="text-center text-xs text-rose-200 py-2">العائلة مغلقة — الإرسال متوقف</p> : (
                  <div className="max-w-3xl mx-auto flex items-end gap-2">
                    <input value={body} maxLength={2000} onChange={e => setBody(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} placeholder="اكتب رسالة للعائلة…" className="field flex-1 min-w-0 !rounded-full !py-3 text-[13px]" />
                    <button onClick={send} disabled={!body.trim() || busy} className="btn-primary w-11 h-11 rounded-full grid place-items-center shrink-0 disabled:opacity-40" aria-label="إرسال رسالة"><Send size={17}/></button>
                  </div>
                )}
              </footer>
            </>
          )}
          {notice && <div className="shrink-0 mx-3 my-2 rounded-xl bg-violet-500/15 p-2.5 text-xs">{notice}</div>}
          <p className="shrink-0 text-center text-[9px] text-white/30 pb-1">الدردشة الحالية تعتمد على تخزين هذا الإصدار؛ التزامن الفعلي بين الأجهزة يتطلب ربط الحسابات والخادم.</p>
        </>
      )}
    </main>
  )
}
