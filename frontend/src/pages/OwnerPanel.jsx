import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Users, Activity, RefreshCw, Search, Ban, CheckCircle2, Crown, Lock, History } from 'lucide-react'
import { auth } from '../lib/auth'
import { useAuthUser } from '../hooks/useApp'

const ACCOUNTS_KEY = 'sahra_local_v1:accounts'
const AUDIT_KEY = 'sahra_local_v1:audit'
const read = (key) => { try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : [] } catch { return [] } }
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value))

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
  const [accounts, setAccounts] = useState([])
  const [audit, setAudit] = useState([])
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('overview')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [collections, setCollections] = useState([])
  const refresh = useCallback(() => {
    setAccounts(read(ACCOUNTS_KEY))
    setAudit(read(AUDIT_KEY).slice().reverse())
    const names = Object.keys(localStorage).filter(key => key.startsWith('sahra_local_v1:') && ![ACCOUNTS_KEY, AUDIT_KEY].includes(key)).sort()
    setCollections(names.map(key => {
      let count = 0
      try { const value = JSON.parse(localStorage.getItem(key) || '[]'); count = Array.isArray(value) ? value.length : (value && typeof value === 'object' ? Object.keys(value).length : 0) } catch {}
      return { name: key.slice('sahra_local_v1:'.length), count }
    }))
  }, [])
  useEffect(() => { if (isOwner) refresh() }, [isOwner, refresh])

  function changeUser(target, change) {
    const reason = window.prompt('اكتب سبب الإجراء (3 أحرف على الأقل)')
    if (!reason || reason.trim().length < 3) return
    setBusy(target.id)
    try {
      const rows = read(ACCOUNTS_KEY)
      const index = rows.findIndex(row => row.id === target.id)
      if (index < 0 || rows[index].role === 'owner') return
      rows[index] = { ...rows[index], ...change, updatedAt: new Date().toISOString() }
      write(ACCOUNTS_KEY, rows)
      const history = read(AUDIT_KEY)
      history.push({
        id: 'audit_' + (globalThis.crypto?.randomUUID?.() || Date.now()),
        actorId: user.id, actorName: user.displayName, action: change.active === undefined ? 'تغيير الصلاحية' : (change.active ? 'تفعيل حساب' : 'إيقاف حساب'),
        targetType: 'account', targetId: target.id, targetEmail: target.email,
        reason: reason.trim(), createdAt: new Date().toISOString()
      })
      write(AUDIT_KEY, history.slice(-500))
      setNotice('تم حفظ التغيير على هذا الجهاز')
      refresh()
    } finally { setBusy('') }
  }

  if (!isOwner) return <div className="flex-1 grid place-items-center p-6">
    <div className="text-center max-w-sm">
      <Lock size={32} className="mx-auto mb-4 text-rose-300" />
      <h2 className="text-xl font-bold mb-2">هذه الصفحة للمالك فقط</h2>
      <p className="text-sm text-white/45 mb-5">صلاحية المالك محفوظة محليًا على هذا الجهاز.</p>
      <button onClick={() => navigate('/')} className="btn-primary px-5 py-3">العودة</button>
    </div>
  </div>

  const filtered = accounts.filter(row => (row.email + ' ' + row.displayName).toLowerCase().includes(query.toLowerCase()))
  return <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-24">
    <div className="max-w-6xl mx-auto">
      <header className="flex items-center justify-between gap-3 mb-6">
        <div><div className="flex items-center gap-2 text-amber-200"><Crown size={20}/><span className="text-xs font-bold">إدارة سهرة المحلية</span></div>
          <h1 className="text-2xl font-bold mt-2">لوحة تحكم المالك</h1>
          <p className="text-xs text-white/40 mt-1">كل البيانات محفوظة على هذا الجهاز فقط</p></div>
        <button onClick={refresh} disabled={!!busy} className="rounded-xl border border-white/10 p-3" aria-label="تحديث"><RefreshCw size={18}/></button>
      </header>
      <div className="flex gap-2 overflow-x-auto mb-5">
        {[['overview','نظرة عامة'],['users','المستخدمون'],['data','بيانات التطبيق'],['audit','سجل الإجراءات']].map(([id,label]) =>
          <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-xl px-4 py-2 text-sm ${tab===id?'bg-violet-600 text-white':'bg-white/5 text-white/55'}`}>{label}</button>)}
      </div>
      {notice && <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200 mb-4">{notice}</div>}
      {tab === 'overview' && <section>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Stat label="إجمالي الحسابات" value={accounts.length} icon={Users}/>
          <Stat label="الحسابات النشطة" value={accounts.filter(x=>x.active!==false).length} icon={Activity}/>
          <Stat label="المديرون" value={accounts.filter(x=>x.role==='admin').length} icon={ShieldCheck}/>
          <Stat label="إجراءات الإدارة" value={audit.length} icon={History}/>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4 text-sm text-white/65">وضع التشغيل: محلي على الجهاز · الحسابات والبيانات لا تتزامن مع أجهزة أخرى. أول حساب يتم إنشاؤه على تثبيت جديد يحصل على صلاحية المالك؛ لا تستخدم هذه النسخة كخدمة عامة قبل إضافة تهيئة مالك آمنة وخادم موثوق.</div>
      </section>}
      {tab === 'users' && <section>
        <div className="flex gap-2 mb-4">
          <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/[.06] px-3"><Search size={17} className="text-white/40"/><input className="w-full bg-transparent py-3 outline-none text-sm" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث بالبريد أو الاسم"/></div>
        </div>
        <div className="space-y-2">{filtered.map(account => <article key={account.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold truncate">{account.displayName || 'بدون اسم'}</p><p className="text-xs text-white/45 truncate">{account.email}</p><p className="text-[11px] text-white/40 mt-1">الصلاحية: {account.role} · {account.active===false?'موقوف':'نشط'}</p></div>
          {account.role==='owner' ? <Crown className="text-amber-300 shrink-0"/> : <div className="flex flex-wrap gap-2 justify-end">
            <button disabled={!!busy} onClick={()=>changeUser(account,{active:account.active===false})} className="rounded-lg border border-white/10 p-2" title={account.active===false?'تفعيل':'إيقاف'}>{account.active===false?<CheckCircle2 size={16}/>:<Ban size={16}/>}</button>
            <button disabled={!!busy} onClick={()=>changeUser(account,{role:account.role==='admin'?'user':'admin'})} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{account.role==='admin'?'إلغاء المدير':'تعيين مدير'}</button>
          </div>}</div></article>)}
          {!filtered.length && <p className="text-center text-sm text-white/40 py-8">لا توجد حسابات على هذا الجهاز</p>}</div>
      </section>}
      {tab === 'data' && <section>
        <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4 mb-4">
          <h2 className="font-bold mb-1">مخازن البيانات المحلية</h2>
          <p className="text-xs text-white/45">عرض أسماء مجموعات البيانات وعدد السجلات فقط؛ لا يتم عرض كلمات المرور أو محتويات الرسائل.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {collections.map(item => <article key={item.name} className="rounded-xl border border-white/10 bg-white/[.035] p-3 flex items-center justify-between gap-3">
            <span className="text-sm truncate" dir="auto">{item.name}</span>
            <span className="text-sm font-bold text-violet-200 tabular-nums">{item.count.toLocaleString('ar-EG')}</span>
          </article>)}
          {!collections.length && <p className="text-sm text-white/40 py-6">لا توجد مجموعات بيانات إضافية حتى الآن.</p>}
        </div>
      </section>}
      {tab === 'audit' && <section className="space-y-2">{audit.map(item => <article key={item.id} className="rounded-xl border border-white/10 bg-white/[.035] p-3">
        <div className="flex items-center gap-2 text-violet-200 text-sm font-semibold"><History size={15}/>{item.action}</div>
        <p className="text-xs text-white/50 mt-1">الحساب: {item.targetEmail || item.targetId}</p><p className="text-xs text-white/40 mt-1">السبب: {item.reason}</p>
        <p className="text-[11px] text-white/35 mt-1">{item.createdAt ? new Date(item.createdAt).toLocaleString('ar-EG') : ''}</p></article>)}
        {!audit.length && <p className="text-center text-sm text-white/40 py-8">لا توجد إجراءات مسجلة بعد</p>}</section>}
    </div>
  </div>
}
