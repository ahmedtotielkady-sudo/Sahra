import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Users, Activity, RefreshCw, Search, Ban, CheckCircle2, Crown, Lock, History, Home, Building2, Mic2, Wallet, Gift, Package, ClipboardList, MessageSquare, Database, Eye, Check, X, UserCog } from 'lucide-react'
import { auth } from '../lib/auth'
import { useAuthUser } from '../hooks/useApp'

const PREFIX = 'sahra_local_v1:'
const ACCOUNTS_KEY = PREFIX + 'accounts'
const AUDIT_KEY = PREFIX + 'audit'
const SECTIONS = [
  { id: 'overview', label: 'الرئيسية', icon: Home },
  { id: 'users', label: 'المستخدمون', icon: Users },
  { id: 'rooms', label: 'الغرف', icon: Mic2, collections: ['rooms'] },
  { id: 'hosts', label: 'المضيفون', icon: UserCog, collections: ['profiles'] },
  { id: 'agencies', label: 'الوكالات', icon: Building2, collections: ['agencies'] },
  { id: 'wallet', label: 'المحافظ والعملات', icon: Wallet, collections: ['wallet'] },
  { id: 'gifts', label: 'الهدايا', icon: Gift, collections: ['wallet'], filter: r => String(r.kind || '').toLowerCase().includes('gift') },
  { id: 'packages', label: 'الباقات وVIP', icon: Package, collections: ['__tiers', '__memberships'] },
  { id: 'requests', label: 'طلبات الشحن والعضويات', icon: ClipboardList, collections: ['requests', '__pending_payments'] },
  { id: 'messages', label: 'الرسائل', icon: MessageSquare, collections: ['messages'] },
  { id: 'reports', label: 'التقارير', icon: Activity, collections: ['rooms', 'wallet', 'requests', '__pending_payments'] },
  { id: 'data', label: 'بيانات التطبيق', icon: Database },
  { id: 'audit', label: 'سجل الإجراءات', icon: History },
]
const read = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value))
const readCollection = name => read(PREFIX + name)
const writeCollection = (name, rows) => write(PREFIX + name, rows)
const fmt = value => value == null || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)
const rowTitle = row => row.displayName || row.name || row.title || row.email || row.userName || row.id || 'سجل بدون اسم'

function Stat({ label, value, icon: Icon }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><Icon size={18} className="text-violet-300 mb-3"/><div className="text-2xl font-bold">{Number(value || 0).toLocaleString('ar-EG')}</div><div className="text-xs text-white/45 mt-1">{label}</div></div>
}

export default function OwnerPanel() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const [tab, setTab] = useState('overview')
  const [accounts, setAccounts] = useState([])
  const [audit, setAudit] = useState([])
  const [collections, setCollections] = useState([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(() => {
    setAccounts(read(ACCOUNTS_KEY))
    setAudit(read(AUDIT_KEY).slice().reverse())
    const names = Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)).sort()
    setCollections(names.map(name => ({ name, count: readCollection(name).length })))
    setRevision(v => v + 1)
  }, [])
  useEffect(() => { if (isOwner) refresh() }, [isOwner, refresh])
  const section = SECTIONS.find(s => s.id === tab) || SECTIONS[0]
  const sectionRows = useMemo(() => (section.collections || []).flatMap(name => {
    const rows = readCollection(name).filter(r => !section.filter || section.filter(r))
    return rows.map(row => ({ ...row, __collection: name }))
  }).filter(row => JSON.stringify(row).toLowerCase().includes(query.toLowerCase())), [section, query, revision])

  function log(action, target, reason) {
    const history = read(AUDIT_KEY)
    history.push({ id: 'audit_' + (globalThis.crypto?.randomUUID?.() || Date.now()), actorId: user?.id, actorName: user?.displayName, action, targetType: 'record', targetId: target.id, targetEmail: target.email || rowTitle(target), reason, createdAt: new Date().toISOString() })
    write(AUDIT_KEY, history.slice(-500))
  }
  function changeUser(target, change) {
    const reason = window.prompt('اكتب سبب الإجراء (3 أحرف على الأقل)')
    if (!reason || reason.trim().length < 3) return
    setBusy(target.id)
    try {
      const rows = read(ACCOUNTS_KEY), index = rows.findIndex(r => r.id === target.id)
      if (index < 0 || rows[index].role === 'owner') return
      rows[index] = { ...rows[index], ...change, updatedAt: new Date().toISOString() }
      write(ACCOUNTS_KEY, rows); log(change.role ? 'تغيير صلاحية مستخدم' : change.active ? 'تفعيل حساب' : 'إيقاف حساب', target, reason.trim())
      setNotice('تم حفظ التغيير محليًا على هذا الجهاز'); refresh()
    } finally { setBusy('') }
  }
  function updateRecord(row, patch, action) {
    const reason = window.prompt('اكتب سبب الإجراء')
    if (!reason || reason.trim().length < 3) return
    const rows = readCollection(row.__collection), index = rows.findIndex(r => r.id === row.id)
    if (index < 0) return
    rows[index] = { ...rows[index], ...patch, updatedAt: new Date().toISOString() }
    writeCollection(row.__collection, rows); log(action, row, reason.trim())
    setNotice('تم تحديث السجل محليًا'); refresh()
  }
  function decideRequest(row, status) {
    updateRecord(row, { status, decidedAt: new Date().toISOString(), decidedBy: user?.id }, status === 'approved' ? 'اعتماد طلب' : 'رفض طلب')
  }

  if (!isOwner) return <div className="flex-1 grid place-items-center p-6"><div className="text-center max-w-sm"><Lock size={32} className="mx-auto mb-4 text-rose-300"/><h2 className="text-xl font-bold mb-2">هذه الصفحة للمالك فقط</h2><p className="text-sm text-white/45 mb-5">صلاحية المالك محفوظة محليًا على هذا الجهاز.</p><button onClick={() => navigate('/')} className="btn-primary px-5 py-3">العودة</button></div></div>

  const pending = [...readCollection('requests'), ...readCollection('__pending_payments')].filter(r => r.status === 'pending').length
  const giftRows = readCollection('wallet').filter(r => String(r.kind || '').toLowerCase().includes('gift'))
  const moneyRows = readCollection('wallet')
  const reportTotal = moneyRows.reduce((n, r) => n + (Number(r.amount) || 0), 0)
  const filteredAccounts = accounts.filter(r => ((r.email || '') + ' ' + (r.phone || '') + ' ' + (r.displayName || '')).toLowerCase().includes(query.toLowerCase()))

  return <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-24"><div className="max-w-6xl mx-auto">
    <header className="flex items-center justify-between gap-3 mb-5"><div><div className="flex items-center gap-2 text-amber-200"><Crown size={20}/><span className="text-xs font-bold">إدارة سهرة المحلية</span></div><h1 className="text-2xl font-bold mt-2">لوحة تحكم المالك</h1><p className="text-xs text-white/40 mt-1">إدارة محلية على هذا الجهاز فقط</p></div><button onClick={refresh} disabled={!!busy} className="rounded-xl border border-white/10 p-3" aria-label="تحديث"><RefreshCw size={18}/></button></header>
    <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 mb-5">{SECTIONS.map(({id,label,icon:Icon}) => <button key={id} onClick={() => {setTab(id);setQuery('')}} className={`flex items-center gap-2 rounded-xl px-3 py-3 text-xs text-right ${tab===id?'bg-violet-600 text-white':'bg-white/5 text-white/60'}`}><Icon size={16}/><span>{label}</span></button>)}</nav>
    {notice && <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200 mb-4">{notice}</div>}
    {tab === 'overview' && <section><div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
      <Stat label="إجمالي الحسابات" value={accounts.length} icon={Users}/><Stat label="الحسابات النشطة" value={accounts.filter(x=>x.active!==false).length} icon={Activity}/><Stat label="الغرف" value={readCollection('rooms').length} icon={Mic2}/><Stat label="الطلبات المعلقة" value={pending} icon={ClipboardList}/>
      <Stat label="الوكالات" value={readCollection('agencies').length} icon={Building2}/><Stat label="سجلات المحافظ" value={moneyRows.length} icon={Wallet}/><Stat label="عمليات الهدايا" value={giftRows.length} icon={Gift}/><Stat label="إجمالي قيمة حركات المحفظة" value={reportTotal} icon={Activity}/>
    </div><div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-amber-100/80">تنبيه: هذه النسخة محلية؛ لا يوجد تزامن بين الأجهزة ولا اعتماد مالي حقيقي. لا تستخدم أرصدة العملات أو قرارات الدفع كحسابات مالية إنتاجية قبل نقل الصلاحيات والتحقق إلى خادم آمن.</div></section>}
    {tab === 'users' && <section><SearchBox value={query} onChange={setQuery} placeholder="ابحث بالبريد أو الاسم"/><div className="space-y-2 mt-3">{filteredAccounts.map(account=><article key={account.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-3 flex items-center justify-between gap-3"><div className="min-w-0"><p className="font-bold truncate">{account.displayName||'بدون اسم'}</p><p className="text-xs text-white/45 truncate">{account.email || account.phone || 'بدون وسيلة اتصال'}</p><p className="text-[11px] text-white/40 mt-1">{account.role} · {account.active===false?'موقوف':'نشط'}</p></div>{account.role==='owner'?<Crown className="text-amber-300"/>:<div className="flex gap-2"><button disabled={!!busy} onClick={()=>changeUser(account,{active:account.active===false})} className="rounded-lg border border-white/10 p-2">{account.active===false?<CheckCircle2 size={16}/>:<Ban size={16}/>}</button><button disabled={!!busy} onClick={()=>changeUser(account,{role:account.role==='admin'?'user':'admin'})} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{account.role==='admin'?'إلغاء المدير':'تعيين مدير'}</button></div>}</article>)}{!filteredAccounts.length&&<Empty/>}</div></section>}
    {section.collections && <section><div className="rounded-xl border border-white/10 bg-white/[.04] p-3 mb-3 text-xs text-white/50">السجلات المعروضة مأخوذة من مخزن التطبيق المحلي. التعديل يغيّر بيانات هذا الجهاز فقط.</div><SearchBox value={query} onChange={setQuery} placeholder="ابحث داخل السجلات"/><div className="space-y-2 mt-3">{sectionRows.map(row=><article key={row.__collection+row.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-bold truncate">{rowTitle(row)}</p><p className="text-[11px] text-white/40">{row.__collection} · {row.status||row.kind||row.role||'سجل'}</p></div><Eye size={16} className="text-violet-200 shrink-0"/></div><div className="grid grid-cols-2 gap-2 mt-3 text-xs text-white/60">{Object.entries(row).filter(([k,v])=>!k.startsWith('__')&&!['id','updatedAt'].includes(k)&&['string','number','boolean'].includes(typeof v)).slice(0,6).map(([k,v])=><div key={k} className="truncate"><span className="text-white/35">{k}: </span>{fmt(v)}</div>)}</div>
      {(['requests','__pending_payments'].includes(row.__collection)&&row.status==='pending')&&<div className="flex gap-2 mt-3"><button onClick={()=>decideRequest(row,'approved')} className="rounded-lg bg-emerald-600/80 px-3 py-2 text-xs flex items-center gap-1"><Check size={14}/> اعتماد</button><button onClick={()=>decideRequest(row,'rejected')} className="rounded-lg bg-rose-600/70 px-3 py-2 text-xs flex items-center gap-1"><X size={14}/> رفض</button></div>}
      {row.__collection==='agencies'&&<div className="flex gap-2 mt-3"><button onClick={()=>updateRecord(row,{status:row.status==='active'?'suspended':'active'},'تغيير حالة وكالة')} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{row.status==='active'?'إيقاف الوكالة':'تفعيل الوكالة'}</button></div>}
      {row.__collection==='profiles'&&<div className="flex gap-2 mt-3"><button onClick={()=>updateRecord(row,{isHost:!row.isHost},'تغيير صفة المضيف')} className="rounded-lg border border-white/10 px-3 py-2 text-xs">{row.isHost?'إلغاء صفة المضيف':'تعيين كمضيف'}</button></div>}
    </article>)}{!sectionRows.length&&<Empty/>}</div></section>}
    {tab === 'data' && <section><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4 mb-3"><h2 className="font-bold mb-1">مخازن البيانات المحلية</h2><p className="text-xs text-white/45">عدد السجلات المحفوظة لكل مجموعة.</p></div><div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">{collections.map(item=><article key={item.name} className="rounded-xl border border-white/10 bg-white/[.035] p-3 flex items-center justify-between gap-3"><span className="text-sm truncate" dir="auto">{item.name}</span><span className="text-sm font-bold text-violet-200">{item.count.toLocaleString('ar-EG')}</span></article>)}</div></section>}
    {tab === 'audit' && <section className="space-y-2">{audit.map(item=><article key={item.id} className="rounded-xl border border-white/10 bg-white/[.035] p-3"><div className="flex items-center gap-2 text-violet-200 text-sm font-semibold"><History size={15}/>{item.action}</div><p className="text-xs text-white/50 mt-1">السجل: {item.targetEmail||item.targetId}</p><p className="text-xs text-white/40 mt-1">السبب: {item.reason}</p><p className="text-[11px] text-white/35 mt-1">{item.createdAt?new Date(item.createdAt).toLocaleString('ar-EG'):''}</p></article>)}{!audit.length&&<Empty/>}</section>}
    <p className="text-[11px] text-white/30 mt-6">ملاحظة: أقسام الشحن والهدايا والمحافظ تعرض السجلات الموجودة فقط؛ لا يتم اختراع بيانات أو بوابات دفع غير متوفرة.</p>
  </div></div>
}

function SearchBox({value,onChange,placeholder}) { return <div className="flex items-center gap-2 rounded-xl bg-white/[.06] px-3"><Search size={17} className="text-white/40"/><input className="w-full bg-transparent py-3 outline-none text-sm" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></div> }
function Empty() { return <p className="text-center text-sm text-white/40 py-8">لا توجد سجلات في هذا القسم على هذا الجهاز.</p> }
