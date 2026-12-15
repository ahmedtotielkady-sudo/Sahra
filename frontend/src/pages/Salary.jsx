import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Coins, Wallet, CheckCircle2, Clock, Plus, XCircle } from 'lucide-react'
import { auth } from '../lib/auth'
import { useAuthUser, useMyProfile } from '../hooks/useApp'
import { localApiCall } from '../lib/local-store'

const PREFIX = 'sahra_local_v1:'
const RATE_EGP_PER_USD = 45
const COINS_PER_1000 = 25
const COINS_PER_USD = RATE_EGP_PER_USD / COINS_PER_1000 * 1000
const read = key => { try { const v = JSON.parse(localStorage.getItem(PREFIX + key) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const money = n => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })
const id = prefix => prefix + (globalThis.crypto?.randomUUID?.() || Date.now() + '_' + Math.random().toString(36).slice(2))

export default function Salary() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const { profile } = useMyProfile()
  const isOwner = !!user && auth.isAppOwner()
  const [rows, setRows] = useState([])
  const [profiles, setProfiles] = useState([])
  const [agencies, setAgencies] = useState([])
  const [accounts, setAccounts] = useState([])
  const [kind, setKind] = useState('host')
  const [targetId, setTargetId] = useState('')
  const [targetQuery, setTargetQuery] = useState('')
  const [usd, setUsd] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const refresh = () => {
    setRows(read('salary_records'))
    setProfiles(read('profiles'))
    setAgencies(read('agencies'))
    setAccounts(read('accounts'))
  }
  useEffect(() => { refresh() }, [])

  const myAgency = useMemo(() => agencies.find(a => a.ownerId === user?.id), [agencies, user?.id])
  const myRows = rows.filter(r => isOwner || (r.kind === 'host' && r.userId === user?.id) || (r.kind === 'agency' && r.agencyId && r.agencyId === myAgency?.id))
  const unpaid = myRows.filter(r => r.status !== 'paid' && r.status !== 'rejected').reduce((sum, r) => sum + Number(r.coins || 0), 0)
  const myPending = myRows.filter(r => r.status === 'requested')
  const hostProfiles = profiles.filter(p => p.isHost === true || p.role === 'host')
  const salaryTargets = (kind === 'host'
    ? hostProfiles.map(p => ({ id: p.userId || String(p.id || '').replace(/^u_/, ''), name: p.name || display(p.userId || String(p.id || '').replace(/^u_/, '')) }))
    : agencies.map(a => ({ id: a.id, name: a.name })))
    .filter(x => x.id && (x.name + ' ' + x.id).toLowerCase().includes(targetQuery.trim().toLowerCase()))
  const display = target => {
    const p = profiles.find(x => x.userId === target || x.id === 'u_' + target)
    const a = accounts.find(x => x.id === target)
    return p?.name || a?.displayName || target
  }

  async function addEntitlement() {
    const amount = Number(usd)
    if (!targetId || !Number.isFinite(amount) || amount <= 0) { setNotice('حدد المستفيد واكتب مبلغًا صحيحًا بالدولار.'); return }
    const agency = agencies.find(a => a.id === targetId)
    const host = accounts.find(a => a.id === targetId)
    if ((kind === 'agency' && !agency) || (kind === 'host' && !host)) { setNotice('المستفيد غير موجود على هذا الجهاز.'); return }
    const now = new Date().toISOString()
    const row = {
      id: id('salary_'), kind, userId: kind === 'host' ? targetId : '',
      agencyId: kind === 'agency' ? targetId : '',
      recipientName: kind === 'host' ? display(targetId) : agency.name,
      usd: amount, coins: Math.round(amount * COINS_PER_USD),
      egp: amount * RATE_EGP_PER_USD, note: note.trim(),
      status: 'earned', createdAt: now, createdBy: user.id,
    }
    setBusy(true)
    try {
      await localApiCall('insert', { collection: 'salary_records', data: row })
      setUsd(''); setNote(''); refresh(); setNotice('تم تسجيل المستحق محليًا.')
    } catch (e) { setNotice(e.message || 'تعذر حفظ المستحق.') }
    finally { setBusy(false) }
  }

  async function requestPayout() {
    const eligible = myRows.filter(r => r.kind === 'host' && r.status === 'earned')
    if (!eligible.length) { setNotice('لا توجد مستحقات متاحة لطلب السحب.'); return }
    setBusy(true)
    try {
      for (const row of eligible) await localApiCall('update', { collection: 'salary_records', id: row.id, data: { ...row, status: 'requested', requestedAt: new Date().toISOString() } })
      refresh(); setNotice('تم إرسال طلب السحب للمالك على هذا الجهاز.')
    } catch (e) { setNotice(e.message || 'تعذر إرسال الطلب.') }
    finally { setBusy(false) }
  }

  async function decide(row, approve) {
    if (!isOwner || row.status !== 'requested') return
    setBusy(true)
    try {
      if (approve && row.kind === 'host') {
        const walletId = 'salary_wallet_' + row.id
        const existing = read('wallet').some(w => w.id === walletId)
        if (!existing) await localApiCall('insert', { collection: 'wallet', data: {
          id: walletId, userId: row.userId, amount: Number(row.coins || 0),
          kind: 'salary_payout', note: 'صرف راتب: ' + (row.note || 'مستحق مضيف'),
          salaryRecordId: row.id, createdAt: new Date().toISOString(), actorId: user.id,
        } })
      }
      if (approve && row.kind === 'agency') {
        const walletId = 'salary_agency_' + row.id
        if (!read('agency_wallet').some(w => w.id === walletId)) await localApiCall('insert', { collection: 'agency_wallet', data: {
          id: walletId, agencyId: row.agencyId, agencyName: row.recipientName,
          amount: Number(row.coins || 0), kind: 'salary_payout',
          note: 'راتب وكالة', salaryRecordId: row.id, createdAt: new Date().toISOString(), actorId: user.id,
        } })
      }
      await localApiCall('update', { collection: 'salary_records', id: row.id, data: { ...row, status: approve ? 'paid' : 'rejected', decidedAt: new Date().toISOString(), decidedBy: user.id } })
      refresh(); setNotice(approve ? 'تم اعتماد الصرف وتسجيل العملات.' : 'تم رفض طلب السحب.')
    } catch (e) { setNotice(e.message || 'تعذر تنفيذ القرار.') }
    finally { setBusy(false) }
  }

  return <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-28 pt-5">
    <div className="mx-auto max-w-3xl">
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 text-sm text-white/55"><ArrowRight size={17}/> رجوع</button>
      <header className="mb-5"><div className="flex items-center gap-2 text-amber-200"><Wallet size={19}/><span className="text-xs font-bold">نظام الرواتب المحلي</span></div><h1 className="mt-2 text-2xl font-bold">الرواتب والمستحقات</h1><p className="mt-1 text-xs text-white/45">الدولار 45 جنيهًا · كل 1000 عملة = 25 جنيهًا · الدولار = {money(COINS_PER_USD)} عملة</p></header>
      {notice && <div className="mb-4 rounded-xl border border-violet-300/20 bg-violet-400/10 p-3 text-sm text-violet-100">{notice}</div>}
      <div className="mb-4 grid grid-cols-2 gap-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><Coins className="mb-2 text-amber-200"/><p className="text-xl font-bold">{money(unpaid)}</p><p className="text-xs text-white/45">مستحقات غير مصروفة (عملة)</p></div><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><Clock className="mb-2 text-violet-200"/><p className="text-xl font-bold">{myPending.length}</p><p className="text-xs text-white/45">طلبات سحب معلقة</p></div></div>

      {isOwner ? <section className="mb-5 rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-4">
        <h2 className="mb-3 font-bold">تسجيل مستحق راتب</h2>
        <div className="mb-3 grid grid-cols-2 gap-2"><button onClick={() => {setKind('host');setTargetId('');setTargetQuery('')}} className={'rounded-xl p-3 text-sm '+(kind==='host'?'bg-violet-600':'bg-white/5')}>مضيف</button><button onClick={() => {setKind('agency');setTargetId('');setTargetQuery('')}} className={'rounded-xl p-3 text-sm '+(kind==='agency'?'bg-violet-600':'bg-white/5')}>وكالة</button></div>
        <label className="mb-1 block text-xs text-white/55">{kind==='host'?'المضيف':'الوكالة'}</label>
        <input className="mb-2 w-full rounded-xl border border-white/10 bg-[#171222] p-3 text-sm" value={targetQuery} onChange={e=>setTargetQuery(e.target.value)} placeholder="ابحث باسم المستفيد أو ID المستخدم/الوكالة"/><select className="w-full rounded-xl border border-white/10 bg-[#171222] p-3 text-sm" value={targetId} onChange={e=>setTargetId(e.target.value)}><option value="">اختر المستفيد ({salaryTargets.length})</option>{salaryTargets.map(x=><option key={x.id} value={x.id}>{x.name} · {x.id}</option>)}</select>
        <label className="mb-1 mt-3 block text-xs text-white/55">المبلغ بالدولار</label><input className="w-full rounded-xl border border-white/10 bg-[#171222] p-3 text-sm" type="number" min="0.01" step="0.01" value={usd} onChange={e=>setUsd(e.target.value)} placeholder="مثال: 5"/>
        <label className="mb-1 mt-3 block text-xs text-white/55">ملاحظة / فترة الاستحقاق</label><input className="w-full rounded-xl border border-white/10 bg-[#171222] p-3 text-sm" value={note} onChange={e=>setNote(e.target.value)} placeholder="راتب شهر ديسمبر"/>
        {Number(usd)>0 && <p className="mt-3 text-sm text-emerald-200">يعادل {money(Number(usd)*45)} جنيهًا · {money(Math.round(Number(usd)*COINS_PER_USD))} عملة</p>}
        <button disabled={busy} onClick={addEntitlement} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 p-3 text-sm font-bold disabled:opacity-40"><Plus size={16}/> تسجيل المستحق</button>
      </section> : profile?.isHost || profile?.role==='host' ? <button disabled={busy || !myRows.some(r=>r.kind==='host'&&r.status==='earned')} onClick={requestPayout} className="mb-5 w-full rounded-xl bg-violet-600 p-3 text-sm font-bold disabled:opacity-40">طلب سحب الراتب بالعملات</button> : null}

      <h2 className="mb-3 font-bold">{isOwner?'كل سجلات الرواتب':'سجل مستحقاتي'}</h2>
      <div className="space-y-2">{myRows.slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(row=><article key={row.id} className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
        <div className="flex items-start justify-between gap-2"><div><b>{row.recipientName}</b><p className="mt-1 text-xs text-white/45">{row.kind==='agency'?'راتب وكالة':'راتب مضيف'} · {row.note||'مستحق راتب'}</p></div><span className={'rounded-full px-2 py-1 text-[10px] '+(row.status==='paid'?'bg-emerald-500/15 text-emerald-200':row.status==='requested'?'bg-amber-500/15 text-amber-200':row.status==='rejected'?'bg-rose-500/15 text-rose-200':'bg-white/10 text-white/60')}>{({earned:'مستحق',requested:'طلب سحب',paid:'تم الصرف',rejected:'مرفوض'})[row.status]||row.status}</span></div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-xl bg-black/20 p-2"><b>{money(row.usd)}$</b><p className="text-[10px] text-white/40">دولار</p></div><div className="rounded-xl bg-black/20 p-2"><b>{money(row.egp)}</b><p className="text-[10px] text-white/40">جنيه</p></div><div className="rounded-xl bg-black/20 p-2"><b>{money(row.coins)}</b><p className="text-[10px] text-white/40">عملة</p></div></div>
        {isOwner && row.status==='requested' && <div className="mt-3 flex gap-2"><button disabled={busy} onClick={()=>decide(row,true)} className="flex-1 rounded-xl bg-emerald-600/80 p-2 text-xs font-bold"><CheckCircle2 size={14} className="inline"/> اعتماد وصرف</button><button disabled={busy} onClick={()=>decide(row,false)} className="rounded-xl bg-rose-500/15 px-3 text-xs text-rose-200"><XCircle size={14} className="inline"/> رفض</button></div>}
        <p className="mt-2 text-[10px] text-white/30">{new Date(row.createdAt).toLocaleString('ar-EG')}</p>
      </article>)}{!myRows.length&&<p className="rounded-xl border border-white/10 p-6 text-center text-sm text-white/40">لا توجد سجلات رواتب حتى الآن.</p>}</div>
      <p className="mt-5 rounded-xl border border-amber-300/15 bg-amber-300/[.04] p-3 text-[11px] leading-6 text-amber-100/70">هذه نسخة محلية تجريبية: البيانات تظهر على هذا الجهاز فقط. اعتماد الراتب يضيف العملات إلى المحفظة المحلية للمضيف أو رصيد الوكالة المحلي، ولا يمثل تحويلًا ماليًا حقيقيًا أو مزامنة بين الأجهزة.</p>
    </div>
  </div>
}
