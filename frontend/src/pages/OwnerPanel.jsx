import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Users, Activity, RefreshCw, Search, Ban, CheckCircle2, Crown, Lock, History } from 'lucide-react'
import { auth } from '../lib/auth'
import { useAuthUser } from '../hooks/useApp'

const API_BASE = String(import.meta.env.VITE_SAHRA_API_URL || '').trim().replace(/\/$/, '')

async function adminRequest(path, options = {}) {
  const token = auth.getToken()
  if (!token || token.split('.').length !== 3) throw new Error('انتهت جلسة الدخول؛ سجل الدخول مرة أخرى')
  let response
  try {
    response = await fetch(API_BASE + '/api/admin' + path, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    })
  } catch {
    throw new Error('تعذر الاتصال بخادم سهرة')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'تعذر تنفيذ طلب الإدارة')
  return data
}

function Stat({ label, value, icon: Icon }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4">
    <Icon size={18} className="text-violet-300 mb-3" />
    <div className="text-2xl font-bold">{Number(value || 0).toLocaleString('ar-EG')}</div>
    <div className="text-xs text-white/45 mt-1">{label}</div>
  </div>
}

export default function OwnerPanel() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const [overview, setOverview] = useState(null)
  const [users, setUsers] = useState([])
  const [audit, setAudit] = useState([])
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('overview')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadOverview = useCallback(async () => {
    const data = await adminRequest('/overview')
    setOverview(data)
  }, [])

  const loadUsers = useCallback(async () => {
    const data = await adminRequest('/users?limit=50&q=' + encodeURIComponent(query))
    setUsers(data.items || [])
  }, [query])

  const loadAudit = useCallback(async () => {
    const data = await adminRequest('/audit?limit=50')
    setAudit(data.items || [])
  }, [])

  const refresh = useCallback(async () => {
    setError('')
    try {
      await Promise.all([loadOverview(), loadUsers(), loadAudit()])
    } catch (e) {
      setError(e.message || 'تعذر تحميل بيانات الإدارة')
    }
  }, [loadOverview, loadUsers, loadAudit])

  useEffect(() => {
    if (isOwner) refresh()
  }, [isOwner, refresh])

  async function changeUser(id, path, body) {
    const reason = window.prompt('اكتب سبب الإجراء (مطلوب، 3 أحرف على الأقل)')
    if (!reason || reason.trim().length < 3) return
    setBusy(id)
    setError('')
    setNotice('')
    try {
      await adminRequest('/users/' + encodeURIComponent(id) + '/' + path, {
        method: 'PATCH',
        body: JSON.stringify({ ...body, reason: reason.trim() })
      })
      setNotice('تم تنفيذ الإجراء وتسجيله في سجل التدقيق')
      await Promise.all([loadUsers(), loadAudit(), loadOverview()])
    } catch (e) {
      setError(e.message || 'تعذر تنفيذ الإجراء')
    } finally {
      setBusy('')
    }
  }

  if (!isOwner) return <div className="flex-1 grid place-items-center p-6">
    <div className="text-center max-w-sm">
      <Lock size={32} className="mx-auto mb-4 text-rose-300" />
      <h2 className="text-xl font-bold mb-2">هذه الصفحة للمالك فقط</h2>
      <p className="text-sm text-white/45 mb-5">صلاحية المالك يتم التحقق منها من جلسة الخادم، وليست من إعدادات الهاتف.</p>
      <button onClick={() => navigate('/')} className="btn-primary px-5 py-3">العودة</button>
    </div>
  </div>

  return <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-24">
    <div className="max-w-6xl mx-auto">
      <header className="flex items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2 text-amber-200"><Crown size={20}/><span className="text-xs font-bold">إدارة سهرة</span></div>
          <h1 className="text-2xl font-bold mt-2">لوحة تحكم المالك</h1>
          <p className="text-xs text-white/40 mt-1">بيانات مباشرة من الخادم وصلاحيات محمية</p>
        </div>
        <button onClick={refresh} disabled={!!busy} className="rounded-xl border border-white/10 p-3" aria-label="تحديث"><RefreshCw size={18}/></button>
      </header>

      <div className="flex gap-2 overflow-x-auto mb-5">
        {[['overview','نظرة عامة'],['users','المستخدمون'],['audit','سجل التدقيق']].map(([id,label]) =>
          <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-xl px-4 py-2 text-sm ${tab===id?'bg-violet-600 text-white':'bg-white/5 text-white/55'}`}>{label}</button>
        )}
      </div>

      {error && <div className="rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200 mb-4">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200 mb-4">{notice}</div>}

      {tab === 'overview' && <section>
        {!overview ? <p className="text-sm text-white/45">جاري تحميل الإحصائيات…</p> : <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="إجمالي الحسابات" value={overview.users?.total} icon={Users}/>
            <Stat label="الحسابات النشطة" value={overview.users?.active} icon={Activity}/>
            <Stat label="الغرف" value={overview.rooms?.total} icon={ShieldCheck}/>
            <Stat label="الوكلاء" value={overview.agencies?.total} icon={Users}/>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
            <h2 className="font-bold mb-3">حالة الخدمات</h2>
            <p className="text-sm text-white/70">قاعدة البيانات: {overview.services?.database === 'connected' ? 'متصلة' : 'غير متصلة'}</p>
            <p className="text-sm text-white/70 mt-2">LiveKit: {overview.services?.livekit === 'configured' ? 'مُعدّ' : 'غير مُعدّ'}</p>
            <p className="text-sm text-white/70 mt-2">إجمالي أرصدة المحافظ: {Number(overview.wallet?.totalBalance || 0).toLocaleString('ar-EG')}</p>
          </div>
        </>}
      </section>}

      {tab === 'users' && <section>
        <form className="flex gap-2 mb-4" onSubmit={e => {e.preventDefault();loadUsers().catch(x=>setError(x.message))}}>
          <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/[.06] px-3"><Search size={17} className="text-white/40"/><input className="w-full bg-transparent py-3 outline-none text-sm" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث بالبريد أو الاسم"/></div>
          <button className="btn-primary px-4 rounded-xl">بحث</button>
        </form>
        <div className="space-y-2">
          {users.map(u => <article key={u.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="font-bold truncate">{u.displayName || 'بدون اسم'}</p><p className="text-xs text-white/45 truncate">{u.email}</p><p className="text-[11px] text-white/40 mt-1">الصلاحية: {u.role} · {u.active ? 'نشط' : 'موقوف'}</p></div>
              {u.role === 'owner' ? <Crown className="text-amber-300 shrink-0"/> : <div className="flex flex-wrap gap-2 justify-end">
                <button disabled={!!busy} onClick={()=>changeUser(u.id,'status',{active:!u.active})} className="rounded-lg border border-white/10 p-2" title={u.active?'إيقاف':'تفعيل'}>{u.active?<Ban size={16}/>:<CheckCircle2 size={16}/>}</button>
                <button disabled={!!busy} onClick={()=>changeUser(u.id,'role',{role:u.role==='admin'?'user':'admin'})} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{u.role==='admin'?'إلغاء المدير':'تعيين مدير'}</button>
              </div>}
            </div>
          </article>)}
          {!users.length && <p className="text-center text-sm text-white/40 py-8">لا توجد حسابات مطابقة</p>}
        </div>
      </section>}

      {tab === 'audit' && <section className="space-y-2">
        {audit.map(item => <article key={item.id} className="rounded-xl border border-white/10 bg-white/[.035] p-3">
          <div className="flex items-center gap-2 text-violet-200 text-sm font-semibold"><History size={15}/>{item.action}</div>
          <p className="text-xs text-white/50 mt-1">الهدف: {item.targetType} · {item.targetId}</p>
          <p className="text-[11px] text-white/35 mt-1">{item.createdAt ? new Date(item.createdAt).toLocaleString('ar-EG') : ''}</p>
        </article>)}
        {!audit.length && <p className="text-center text-sm text-white/40 py-8">لا توجد إجراءات مسجلة بعد</p>}
      </section>}
    </div>
  </div>
}
