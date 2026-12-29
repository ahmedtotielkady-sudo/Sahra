import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Coins, LogOut, ShieldCheck, Sparkles, Mic, MessageCircle, Crown,
  Loader2, Check, BadgeCheck, ChevronLeft, Pencil, Camera, Globe2, X, Save, Building2,
} from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import PayrollStatus from '../components/PayrollStatus'
import { useLiveShared } from '../lib/useLive'
import {
  useAuthUser, useMyProfile, useWallet, roleOf, ROLE_LABEL, APP_GROUP, fmt,
} from '../hooks/useApp'

const MAX_LOCAL_AVATAR_BYTES = 1024 * 1024

function imageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'))
    reader.readAsDataURL(file)
  })
}

const COUNTRIES = [
  'مصر', 'السعودية', 'الإمارات', 'الكويت', 'قطر', 'البحرين', 'عمان', 'الأردن',
  'فلسطين', 'لبنان', 'سوريا', 'العراق', 'اليمن', 'السودان', 'ليبيا', 'تونس',
  'الجزائر', 'المغرب', 'موريتانيا', 'الصومال', 'جيبوتي', 'جزر القمر', 'تركيا',
  'أخرى',
]

export default function Profile() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const { profile } = useMyProfile()
  const { balance } = useWallet()
  const role = roleOf(profile, isOwner)

  const { data: reqRows } = useLiveShared('requests', { order: '-createdAt', limit: 20 })
  const agentReq = (reqRows || []).find((r) => r.type === 'agent' && r.userId === user?.id)

  const { data: membershipRows } = useLiveShared('__memberships', { order: '-startedAt', limit: 100 })
  const { data: tierRows } = useLiveShared('__tiers', { order: 'name', limit: 100 })
  const activeMembership = (membershipRows || [])
    .filter((row) => row.userId === user?.id && row.status === 'active')
    .filter((row) => !row.expiresAt || new Date(row.expiresAt).getTime() > Date.now())
    .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime())[0]
  const activeTier = activeMembership
    ? (tierRows || []).find((tier) => tier.id === activeMembership.tierId)
    : null

  // message / voice counts come from server aggregates — never from pulling rows
  const [myStats, setMyStats] = useState({ messages: 0, voice: 0 })
  useEffect(() => {
    if (!user) return
    let alive = true
    ;(async () => {
      try {
        const [total, voice] = await Promise.all([
          db.countShared('messages', { userId: user.id }),
          db.countShared('messages', { userId: user.id, kind: 'voice' }),
        ])
        if (alive) setMyStats({ messages: total || 0, voice: voice || 0 })
      } catch (e) {
        /* ignore */
      }
    })()
    return () => {
      alive = false
    }
  }, [user && user.id, profile && profile.role])

  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const displayName = profile?.name || user?.displayName || 'مستخدم'
  const country = profile?.country || ''
  const countryLocked = !!country && profile?.countryLocked !== false

  /* ── edit sheet ───────────────────────────────────────────── */
  const [editOpen, setEditOpen] = useState(false)
  const [eName, setEName] = useState('')
  const [eCountry, setECountry] = useState('')
  const [eAvatar, setEAvatar] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [eErr, setEErr] = useState('')
  const fileRef = useRef(null)

  // a brand-new account has no country yet — ask once, right on the profile
  const [firstCountry, setFirstCountry] = useState('')
  const [savingCountry, setSavingCountry] = useState(false)
  const [frameBusy, setFrameBusy] = useState(false)
  const avatarFrame = ['gold', 'violet', 'emerald'].includes(profile?.avatarFrame) ? profile.avatarFrame : 'gold'
  const avatarFrameClasses = { gold: 'ring-4 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.35)]', violet: 'ring-4 ring-violet-400 shadow-[0_0_20px_rgba(167,139,250,0.35)]', emerald: 'ring-4 ring-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.3)]' }
  const configuredFrames = Array.isArray(activeMembership?.quotas?.avatarFrames)
    ? activeMembership.quotas.avatarFrames.filter((frame) => ['gold', 'violet', 'emerald'].includes(frame))
    : null
  const frameAllowed = (frame) => frame === 'gold' || configuredFrames === null || configuredFrames.includes(frame)

  async function chooseAvatarFrame(frame) {
    if (!['gold', 'violet', 'emerald'].includes(frame) || frameBusy) return
    if (!frameAllowed(frame)) {
      setErr('هذا الإطار غير متاح ضمن صلاحيات عضويتك الحالية.')
      return
    }
    setFrameBusy(true)
    setErr('')
    try {
      await db.updateShared('profiles', (profile && profile.id) || 'u_' + user.id, { avatarFrame: frame })
      setMsg('تم تغيير إطار الصورة')
      setTimeout(() => setMsg(''), 2500)
    } catch (e) {
      setErr(e.message || 'تعذر تغيير الإطار')
    } finally {
      setFrameBusy(false)
    }
  }

  // Profile tools: personal tasks are private to the signed-in account.
  const [toolPanel, setToolPanel] = useState('')
  const [toolRows, setToolRows] = useState([])
  const [toolInput, setToolInput] = useState('')
  const [toolBusy, setToolBusy] = useState(false)

  useEffect(() => {
    if (!user?.id || toolPanel !== 'tasks') return
    let alive = true
    db.select('profile_tasks', { userId: user.id }, { order: '-createdAt', limit: 50 })
      .then(rows => { if (alive) setToolRows(rows || []) })
      .catch(() => { if (alive) setToolRows([]) })
    return () => { alive = false }
  }, [user?.id, toolPanel])

  async function addProfileTask() {
    const title = toolInput.trim()
    if (!title || !user?.id) return
    setToolBusy(true)
    try {
      const row = await db.insert('profile_tasks', { userId: user.id, title, done: false })
      setToolRows(rows => [row, ...rows])
      setToolInput('')
    } catch (e) { setErr(e.message || 'تعذر إضافة المهمة') }
    finally { setToolBusy(false) }
  }

  async function toggleProfileTask(row) {
    try {
      const updated = await db.update('profile_tasks', row.id, { done: !row.done })
      setToolRows(rows => rows.map(item => item.id === row.id ? updated : item))
    } catch (e) { setErr(e.message || 'تعذر تحديث المهمة') }
  }

  async function sendProfileRequest(type) {
    const target = toolInput.trim()
    if (!target || !user?.id) return
    setToolBusy(true)
    try {
      await db.insertShared('requests', {
        type, userId: user.id, userName: displayName, targetId: target, status: 'pending'
      }, undefined, { groupId: APP_GROUP, visibleTo: 'creator-and-admin' })
      setToolInput('')
      setToolPanel('')
      setMsg(type === 'partner_request' ? 'تم إرسال طلب الشراكة' : 'تم إرسال طلب الانضمام للأسرة')
      setTimeout(() => setMsg(''), 3200)
    } catch (e) { setErr(e.message || 'تعذر إرسال الطلب') }
    finally { setToolBusy(false) }
  }

  function openEdit() {
    setEName(displayName)
    setECountry(country)
    setEAvatar(profile?.avatarUrl || '')
    setEErr('')
    setEditOpen(true)
  }

  async function pickAvatar(e) {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    setUploading(true)
    setEErr('')
    try {
      if (!file.type.startsWith('image/')) throw new Error('اختر ملف صورة صالحًا')
      if (file.size > MAX_LOCAL_AVATAR_BYTES) throw new Error('حجم الصورة يجب ألا يتجاوز 1 ميجابايت في النسخة المحلية')
      const dataUrl = await imageAsDataUrl(file)
      setEAvatar(dataUrl)
    } catch (ex) {
      setEErr(ex.message || 'تعذر رفع الصورة')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function saveProfile() {
    const name = eName.trim()
    if (!name) {
      setEErr('اكتب اسمك')
      return
    }
    if (!country && !eCountry) {
      setEErr('اختر بلدك')
      return
    }
    if (countryLocked && eCountry !== country) {
      setEErr('تغيير البلد مقفل — يسمح به مالك التطبيق مرة أخرى')
      return
    }
    setSaving(true)
    setEErr('')
    try {
      const patch = { name, avatarUrl: eAvatar || '' }
      if (!country) {
        // first time: set once and lock
        patch.country = eCountry
        patch.countryLocked = true
      } else if (eCountry !== country) {
        patch.country = eCountry
        patch.countryLocked = true
      }
      await db.updateShared('profiles', (profile && profile.id) || 'u_' + user.id, patch)
      setMsg('تم تحديث ملفك الشخصي')
      setEditOpen(false)
      setTimeout(() => setMsg(''), 3200)
    } catch (ex) {
      setEErr(ex.message || 'تعذر الحفظ')
    } finally {
      setSaving(false)
    }
  }

  async function saveFirstCountry() {
    if (!firstCountry) return
    setSavingCountry(true)
    setErr('')
    try {
      await db.updateShared('profiles', (profile && profile.id) || 'u_' + user.id, {
        country: firstCountry,
        countryLocked: true,
      })
      setMsg('تم تحديد بلدك — لا يمكن تغييره إلا بموافقة الإدارة')
      setTimeout(() => setMsg(''), 3600)
    } catch (ex) {
      setErr(ex.message || 'تعذر حفظ البلد')
    } finally {
      setSavingCountry(false)
    }
  }

  async function requestAgent() {
    setBusy(true)
    setErr('')
    setMsg('')
    try {
      await db.insertShared(
        'requests',
        {
          type: 'agent',
          userId: user.id,
          userName: displayName,
          status: 'pending',
        },
        undefined,
        { groupId: APP_GROUP, visibleTo: 'creator-and-admin' }
      )
      setMsg('تم إرسال طلب الانضمام لفريق الوكلاء — بانتظار موافقة المالك')
    } catch (e) {
      setErr(e.message || 'تعذر إرسال الطلب')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.9rem)] pb-28 md:pb-10">
      <div className="max-w-2xl mx-auto w-full">
        <div className="rounded-3xl glass p-5 mb-4">
          <div className="flex items-center gap-4">
            <button
              onClick={openEdit}
              className={`relative w-20 h-20 rounded-full overflow-hidden bg-gradient-to-br from-violet-600 to-amber-500 grid place-items-center text-2xl font-bold shrink-0 text-white ${avatarFrameClasses[avatarFrame]}`}
              aria-label="تغيير الصورة"
            >
              {profile?.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                (displayName || 'م').slice(0, 1)
              )}
              <span className="absolute bottom-0 inset-x-0 bg-black/55 py-0.5 grid place-items-center">
                <Camera size={11} className="text-white/90" />
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-display text-xl truncate">{displayName}</p>
              <p className="text-[11px] text-white/45 truncate">{user?.email || user?.phone || 'حساب سهرة'}</p>
              <p className="text-[10px] text-amber-200/80 mt-1 truncate" dir="ltr">ID: {user?.publicId || '—'}</p>
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 text-[10px] rounded-full px-2 py-0.5 ${
                    role === 'owner'
                      ? 'bg-amber-400/20 text-amber-200'
                      : role === 'agent'
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'bg-white/[0.08] text-white/60'
                  }`}
                >
                  {role === 'owner' ? <Crown size={11} /> : role === 'agent' ? <BadgeCheck size={11} /> : null}
                  {ROLE_LABEL[role]}
                </span>
                {country && (
                  <span className="inline-flex items-center gap-1 text-[10px] rounded-full px-2 py-0.5 bg-emerald-500/[0.15] text-emerald-200">
                    <Globe2 size={10} /> {country}
                  </span>
                )}
              </div>
            </div>
            <button onClick={openEdit} className="press w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center shrink-0" aria-label="تعديل">
              <Pencil size={15} />
            </button>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <span className="text-[10px] text-white/45 shrink-0">إطار الصورة</span>
            <div className="flex items-center gap-2 flex-1">
              <button type="button" disabled={frameBusy || !frameAllowed('gold')} onClick={() => chooseAvatarFrame('gold')} aria-label="الإطار الذهبي" className={`w-8 h-8 rounded-full border-2 border-amber-300 bg-amber-400/15 ${avatarFrame === 'gold' ? 'ring-2 ring-amber-200 ring-offset-2 ring-offset-[#171326]' : ''}`} />
              <button type="button" disabled={frameBusy || !frameAllowed('violet')} onClick={() => chooseAvatarFrame('violet')} aria-label="الإطار البنفسجي" className={`w-8 h-8 rounded-full border-2 border-violet-400 bg-violet-400/15 ${avatarFrame === 'violet' ? 'ring-2 ring-violet-200 ring-offset-2 ring-offset-[#171326]' : ''}`} />
              <button type="button" disabled={frameBusy || !frameAllowed('emerald')} onClick={() => chooseAvatarFrame('emerald')} aria-label="الإطار الأخضر" className={`w-8 h-8 rounded-full border-2 border-emerald-400 bg-emerald-400/15 ${avatarFrame === 'emerald' ? 'ring-2 ring-emerald-200 ring-offset-2 ring-offset-[#171326]' : ''}`} />
              <span className="text-[10px] text-white/35">{frameBusy ? 'جارٍ الحفظ…' : 'اختر إطارك'}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-5">
            <button onClick={() => navigate('/wallet')} className="press rounded-2xl bg-amber-400/[0.12] border border-amber-300/20 p-3 text-center">
              <Coins size={16} className="mx-auto text-amber-300 mb-1" />
              <p className="text-sm font-bold">{fmt(balance)}</p>
              <p className="text-[10px] text-white/40">عملة</p>
            </button>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
              <MessageCircle size={16} className="mx-auto text-violet-300 mb-1" />
              <p className="text-sm font-bold">{fmt(myStats.messages)}</p>
              <p className="text-[10px] text-white/40">رسالة</p>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
              <Mic size={16} className="mx-auto text-emerald-300 mb-1" />
              <p className="text-sm font-bold">{fmt(myStats.voice)}</p>
              <p className="text-[10px] text-white/40">صوتية</p>
            </div>
          </div>
        </div>


        <section className="rounded-3xl glass p-4 mb-4">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => navigate('/wallet')} className="flex items-center gap-2 font-bold"><Coins size={20} className="text-amber-300"/> محفظة النقود <span className="text-sm text-amber-200">{fmt(balance)}</span></button>
            <button onClick={() => navigate('/wallet')} className="text-sm text-white/50 flex items-center gap-1">عرض <ChevronLeft size={16}/></button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => navigate('/wallet')} className="min-h-[104px] rounded-2xl bg-gradient-to-l from-amber-400/20 to-amber-300/5 border border-amber-300/20 text-right p-4 flex items-center justify-between gap-2">
              <div><p className="font-bold text-amber-100">VIP / SVIP</p><p className="text-xs text-white/50 mt-1">الباقات والعضويات</p></div><Crown size={34} className="text-amber-500"/>
            </button>
            <button onClick={() => navigate('/wallet')} className="min-h-[104px] rounded-2xl bg-gradient-to-l from-violet-500/25 to-violet-400/5 border border-violet-400/20 text-right p-4 flex items-center justify-between gap-2">
              <div><p className="font-bold text-violet-100">سجل العملات</p><p className="text-xs text-white/55 mt-1">الشحن والسحب والحركات</p></div><Coins size={32} className="text-violet-300"/>
            </button>
          </div>
        </section>
        <section className="rounded-3xl glass p-4 mb-4">
          <div className="flex items-center gap-2 mb-2">
            <Crown size={18} className="text-amber-300" />
            <h2 className="font-bold">عضوية VIP</h2>
          </div>
          {activeMembership ? (
            <>
              <p className="text-sm font-bold text-amber-200">{activeTier?.name || activeMembership.tierId || 'VIP'}</p>
              <p className="text-[11px] text-white/45 mt-1">
                {activeMembership.expiresAt
                  ? 'تنتهي في ' + new Date(activeMembership.expiresAt).toLocaleDateString('ar-EG')
                  : 'عضوية فعالة — دون تاريخ انتهاء مسجل'}
              </p>
            </>
          ) : (
            <p className="text-xs text-white/45">لا توجد عضوية VIP فعالة على هذا الحساب حاليًا.</p>
          )}
          <button onClick={() => navigate('/wallet')} className="mt-3 text-xs text-violet-200">عرض العضويات والباقات</button>
        </section>
        <PayrollStatus />

        <section className="rounded-3xl glass p-4 mb-4">
          <h2 className="font-bold text-lg mb-4">وظائف أساسية</h2>
          <div className="grid grid-cols-4 gap-2">
            <button onClick={() => navigate('/wallet')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-amber-500/15 grid place-items-center"><Coins className="text-amber-300" size={27}/></span><span className="text-xs text-white/70">المستلمة</span></button>
            <button onClick={() => setToolPanel('tasks')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-emerald-500/15 grid place-items-center"><Check className="text-emerald-300" size={27}/></span><span className="text-xs text-white/70">المهام</span></button>
            <button onClick={() => setToolPanel('partner')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-pink-500/15 grid place-items-center"><Sparkles className="text-pink-300" size={27}/></span><span className="text-xs text-white/70">الشركاء</span></button>
            <button onClick={() => navigate('/family')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-violet-500/15 grid place-items-center"><ShieldCheck className="text-violet-300" size={27}/></span><span className="text-xs text-white/70">الأسرة</span></button>
            <button onClick={() => navigate('/agency')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-violet-500/15 grid place-items-center"><Building2 className="text-violet-300" size={27}/></span><span className="text-xs text-white/70">الوكالة</span></button>
            <button onClick={() => navigate('/messages')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-violet-500/15 grid place-items-center"><MessageCircle className="text-violet-300" size={27}/></span><span className="text-xs text-white/70">الرسائل</span></button>
            <button onClick={() => navigate('/games')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-amber-500/15 grid place-items-center"><Sparkles className="text-amber-300" size={27}/></span><span className="text-xs text-white/70">الألعاب</span></button>
            <button onClick={() => navigate('/')} className="flex flex-col items-center gap-2 rounded-2xl p-2 active:scale-95"><span className="w-14 h-14 rounded-2xl bg-amber-500/15 grid place-items-center"><Mic className="text-amber-300" size={27}/></span><span className="text-xs text-white/70">الغرف</span></button>
          </div>
        </section>
        {toolPanel && (
          <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-3" style={{ height: 'var(--visual-height, 100dvh)' }} onClick={() => setToolPanel('')}>
            <div className="w-full md:max-w-md rounded-3xl glass border border-violet-300/20 p-5 max-h-[82%] overflow-y-auto" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg">{toolPanel === 'tasks' ? 'مهامي' : toolPanel === 'partner' ? 'الشركاء' : 'الأسرة'}</h3>
                <button onClick={() => setToolPanel('')} className="w-8 h-8 rounded-full bg-white/10">×</button>
              </div>
              {toolPanel === 'tasks' ? (
                <>
                  <div className="flex gap-2 mb-3"><input className="field flex-1 min-w-0" value={toolInput} onChange={e => setToolInput(e.target.value)} placeholder="اكتب مهمة شخصية"/><button disabled={toolBusy || !toolInput.trim()} onClick={addProfileTask} className="btn-primary px-4">إضافة</button></div>
                  <div className="space-y-2">{toolRows.length ? toolRows.map(row => <button key={row.id} onClick={() => toggleProfileTask(row)} className="w-full text-right rounded-xl bg-white/5 border border-white/10 p-3 flex items-center gap-2"><span className={row.done ? 'text-emerald-300' : 'text-white/40'}>{row.done ? '✓' : '○'}</span><span className={row.done ? 'line-through text-white/40' : ''}>{row.title}</span></button>) : <p className="text-sm text-white/45 text-center py-5">لا توجد مهام بعد. أضف أول مهمة لك.</p>}</div>
                  <p className="text-[10px] text-white/35 mt-3">هذه مهام شخصية محفوظة على هذا الجهاز، ولا تمنح عملات أو مكافآت.</p>
                </>
              ) : (
                <>
                  <p className="text-xs text-white/45 mb-3">{toolPanel === 'partner' ? 'أدخل ID المستخدم لإرسال طلب شراكة.' : 'أدخل ID الأسرة لإرسال طلب انضمام.'}</p>
                  <input className="field w-full mb-3" value={toolInput} onChange={e => setToolInput(e.target.value)} placeholder={toolPanel === 'partner' ? 'ID الشريك' : 'ID الأسرة'}/>
                  <button disabled={toolBusy || !toolInput.trim()} onClick={() => sendProfileRequest(toolPanel === 'partner' ? 'partner_request' : 'family_join')} className="btn-primary w-full py-3">{toolBusy ? 'جارٍ الإرسال...' : 'إرسال الطلب'}</button>
                  <p className="text-[10px] text-white/35 mt-3">الطلب يُسجل للمراجعة، ولا يتم إنشاء شراكة أو عضوية تلقائيًا.</p>
                </>
              )}
            </div>
          </div>
        )}

        {msg && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-500/[0.15] border border-emerald-400/25 px-3.5 py-2.5 text-xs text-emerald-200">
            <Check size={14} /> {msg}
          </div>
        )}
        {err && (
          <div className="mb-4 rounded-2xl bg-rose-500/[0.15] border border-rose-400/25 px-3.5 py-2.5 text-xs text-rose-200">
            {err}
          </div>
        )}

        {!country && (
          <div className="rounded-3xl glass p-4 mb-4 border-amber-300/25">
            <p className="text-sm font-bold flex items-center gap-2 mb-1">
              <Globe2 size={15} className="text-amber-300" /> اختر بلدك
            </p>
            <p className="text-[11px] text-white/40 leading-relaxed mb-3">
              البلد يُحدَّد مرة واحدة عند التسجيل. بعد ذلك لا يمكن تغييره إلا إذا سمح لك مالك التطبيق.
            </p>
            <select
              className="field mb-2"
              value={firstCountry}
              onChange={(e) => setFirstCountry(e.target.value)}
            >
              <option value="">— اختر البلد —</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              onClick={saveFirstCountry}
              disabled={!firstCountry || savingCountry}
              className="btn-gold w-full py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {savingCountry ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              تأكيد البلد
            </button>
          </div>
        )}

        {role === 'user' && (
          <div className="rounded-3xl glass p-4 mb-4">
            <div className="flex items-start gap-3 mb-3">
              <div className="w-10 h-10 rounded-2xl bg-violet-500/20 grid place-items-center shrink-0">
                <Sparkles size={18} className="text-violet-300" />
              </div>
              <div>
                <p className="text-sm font-semibold">انضم لفريق الوكلاء</p>
                <p className="text-[11px] text-white/40 leading-relaxed mt-0.5">
                  الوكلاء يستطيعون إنشاء غرف صوتية وإدارة المنصة وإنشاء وكالة باسمهم.
                </p>
              </div>
            </div>
            {agentReq ? (
              <p className="text-[11px] rounded-xl bg-white/5 px-3 py-2 text-white/50">
                {agentReq.status === 'pending'
                  ? 'طلبك قيد المراجعة من المالك'
                  : agentReq.status === 'approved'
                  ? 'تمت الموافقة على طلبك'
                  : 'تم رفض الطلب — تواصل مع الإدارة'}
              </p>
            ) : (
              <button onClick={requestAgent} disabled={busy} className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                إرسال طلب وكيل
              </button>
            )}
          </div>
        )}

        <div className="space-y-2">
          <button
            onClick={openEdit}
            className="press w-full flex items-center gap-3 rounded-2xl glass px-4 py-3.5 hover:border-violet-400/40"
          >
            <Pencil size={17} className="text-violet-300" />
            <span className="text-sm flex-1 text-right">تعديل الاسم والصورة والبلد</span>
            <ChevronLeft size={16} className="text-white/30" />
          </button>

          <button
            onClick={() => navigate('/agency')}
            className="press w-full flex items-center gap-3 rounded-2xl glass px-4 py-3.5 hover:border-amber-300/40"
          >
            <Building2 size={17} className="text-amber-300" />
            <span className="text-sm flex-1 text-right">بيانات الوكيل والوكالة</span>
            <ChevronLeft size={16} className="text-white/30" />
          </button>

          {isOwner && (
            <button
              onClick={() => navigate('/owner')}
              className="press w-full flex items-center gap-3 rounded-2xl glass px-4 py-3.5 hover:border-amber-300/40"
            >
              <ShieldCheck size={17} className="text-amber-300" />
              <span className="text-sm flex-1 text-right">لوحة تحكم المالك</span>
              <ChevronLeft size={16} className="text-white/30" />
            </button>
          )}

          <button
            onClick={() => navigate('/wallet')}
            className="press w-full flex items-center gap-3 rounded-2xl glass px-4 py-3.5 hover:border-violet-400/40"
          >
            <Coins size={17} className="text-violet-300" />
            <span className="text-sm flex-1 text-right">المحفظة وسجل الحركات</span>
            <ChevronLeft size={16} className="text-white/30" />
          </button>

          <button
            onClick={() => auth.signOut()}
            className="press w-full flex items-center gap-3 rounded-2xl bg-rose-500/10 border border-rose-400/25 px-4 py-3.5"
          >
            <LogOut size={17} className="text-rose-300" />
            <span className="text-sm flex-1 text-right text-rose-200">تسجيل الخروج</span>
          </button>
        </div>

        <p className="text-center text-[10px] text-white/20 mt-6">
          {profile?.banned ? 'حسابك محظور من المشاركة في الغرف' : 'حسابك نشط'}
        </p>
      </div>

      {editOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setEditOpen(false)}
        >
          <div
            className="w-full md:max-w-md bg-[#100c22] border border-white/10 rounded-t-3xl md:rounded-3xl p-5 max-h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg">تعديل الملف الشخصي</h3>
              <button onClick={() => setEditOpen(false)} className="w-8 h-8 rounded-full bg-white/[0.08] grid place-items-center" aria-label="إغلاق">
                <X size={15} />
              </button>
            </div>

            <div className="flex flex-col items-center mb-4">
              <div className="relative w-24 h-24 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-600 grid place-items-center text-3xl font-bold">
                {eAvatar ? (
                  <img src={eAvatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  (eName || displayName || 'م').slice(0, 1)
                )}
                {uploading && (
                  <span className="absolute inset-0 bg-black/60 grid place-items-center">
                    <Loader2 size={20} className="animate-spin text-white" />
                  </span>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickAvatar} />
              <button
                onClick={() => fileRef.current && fileRef.current.click()}
                disabled={uploading}
                className="btn-ghost mt-3 px-4 py-2 text-xs flex items-center gap-1.5"
              >
                <Camera size={13} /> تغيير الصورة
              </button>
              {eAvatar && (
                <button onClick={() => setEAvatar('')} className="text-[11px] text-rose-300 mt-2">
                  حذف الصورة
                </button>
              )}
            </div>

            <label className="text-[11px] text-white/45 mb-1.5 block">الاسم</label>
            <input
              className="field mb-3"
              value={eName}
              onChange={(e) => setEName(e.target.value)}
              placeholder="اسمك"
              maxLength={40}
            />

            <label className="text-[11px] text-white/45 mb-1.5 block flex items-center gap-1.5">
              <Globe2 size={12} /> البلد
            </label>
            {countryLocked ? (
              <>
                <div className="field flex items-center justify-between opacity-70">
                  <span>{country}</span>
                  <span className="text-[10px] text-amber-200">مقفل</span>
                </div>
                <p className="text-[10px] text-white/35 mt-1.5 leading-relaxed">
                  البلد يُحدَّد مرة واحدة. لتغييره تواصل مع مالك التطبيق ليسمح لك بتعديله مرة أخرى.
                </p>
              </>
            ) : (
              <select className="field mb-1" value={eCountry} onChange={(e) => setECountry(e.target.value)}>
                <option value="">— اختر البلد —</option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}

            {eErr && (
              <p className="text-[11px] text-rose-300 bg-rose-500/[0.12] border border-rose-400/25 rounded-xl px-3 py-2 mt-3">
                {eErr}
              </p>
            )}

            <button
              onClick={saveProfile}
              disabled={saving || uploading}
              className="btn-primary w-full mt-4 py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              حفظ التعديلات
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
