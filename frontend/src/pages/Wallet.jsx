import { useEffect, useRef, useState } from 'react'
import {
  Coins, ArrowDownLeft, ArrowUpRight, Gift, Loader2, Check, Clock, X, Sparkles,
  Copy, Upload, ImageIcon, Wallet as WalletIcon, ShieldCheck, Headphones, Trash2,
} from 'lucide-react'
import { db } from '../lib/db'
import { auth } from '../lib/auth'
import { useLiveShared } from '../lib/useLive'
import { useAuthUser, useMyProfile, useSettings, useWallet, APP_GROUP, fmt, timeAgo } from '../hooks/useApp'

const MAX_LOCAL_RECEIPT_BYTES = 1024 * 1024

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('تعذر قراءة صورة الإيصال'))
    reader.readAsDataURL(file)
  })
}

const KIND_LABEL = {
  topup: 'شحن رصيد',
  grant: 'منحة من الإدارة',
  gift_sent: 'هدية مُرسلة',
  gift_received: 'هدية مستلمة',
  refund: 'استرجاع',
}

export default function WalletPage() {
  const user = useAuthUser()
  const { profile } = useMyProfile(user)
  const { balance, rows } = useWallet()
  const { settings } = useSettings()

  const { data: packages } = useLiveShared('packages', { order: 'sortOrder' })
  const { data: reqRows } = useLiveShared('requests', { order: '-createdAt', limit: 50 })
  const myRequests = (reqRows || []).filter((r) => r.type === 'topup' && r.userId === user?.id)

  const [selected, setSelected] = useState(null)
  const [payerNumber, setPayerNumber] = useState('')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [payout, setPayout] = useState({ availableMinor: 0, withdrawals: [] })
  const [payoutAmount, setPayoutAmount] = useState('')
  const [payoutMethod, setPayoutMethod] = useState('mobile_wallet')
  const [payoutDetails, setPayoutDetails] = useState('')
  const [payoutBusy, setPayoutBusy] = useState(false)
  const [payoutMessage, setPayoutMessage] = useState('')
  const apiBase = String(import.meta.env.VITE_API_BASE || '').replace(/\\/$/, '')
  const fileRef = useRef(null)

  useEffect(() => {
    if (!apiBase || !auth.getToken()) return
    let alive = true
    const load = async () => {
      try {
        const response = await fetch(apiBase + '/api/payouts/me', { headers: { Authorization: 'Bearer ' + auth.getToken() } })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'تعذر تحميل المستحقات')
        if (alive) setPayout({ availableMinor: Number(data.availableMinor) || 0, withdrawals: Array.isArray(data.withdrawals) ? data.withdrawals : [] })
      } catch (e) { if (alive) setPayoutMessage(e.message || 'تعذر تحميل المستحقات') }
    }
    load()
    return () => { alive = false }
  }, [apiBase])

  async function requestPayout() {
    const amount = Math.round(Number(payoutAmount) * 100)
    if (!apiBase) return setPayoutMessage('السحب غير متاح في نسخة التشغيل المحلية. يلزم ربط التطبيق بسيرفر سهرة.')
    if (!Number.isSafeInteger(amount) || amount < 100) return setPayoutMessage('الحد الأدنى للسحب جنيه واحد.')
    if (!payoutDetails.trim() || payoutDetails.trim().length < 5) return setPayoutMessage('اكتب رقم المحفظة أو بيانات الحساب بشكل صحيح.')
    if (amount > payout.availableMinor) return setPayoutMessage('المبلغ أكبر من المستحقات المتاحة.')
    setPayoutBusy(true); setPayoutMessage('')
    try {
      const response = await fetch(apiBase + '/api/payouts/withdrawals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.getToken() },
        body: JSON.stringify({ amountMinor: amount, payoutMethod, payoutDetails: payoutDetails.trim(), idempotencyKey: 'wd-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2)) })
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error === 'INSUFFICIENT_APPROVED_EARNINGS' ? 'المستحقات المعتمدة غير كافية.' : data.error || 'تعذر إرسال طلب السحب')
      setPayoutAmount(''); setPayoutDetails('')
      setPayoutMessage('تم إرسال طلب السحب للإدارة.')
      const refresh = await fetch(apiBase + '/api/payouts/me', { headers: { Authorization: 'Bearer ' + auth.getToken() } })
      const latest = await refresh.json().catch(() => ({}))
      if (refresh.ok) setPayout({ availableMinor: Number(latest.availableMinor) || 0, withdrawals: Array.isArray(latest.withdrawals) ? latest.withdrawals : [] })
    } catch (e) { setPayoutMessage(e.message || 'تعذر إرسال طلب السحب') }
    finally { setPayoutBusy(false) }
  }

  const pkgs = (packages || []).filter((p) => p.active !== false)
  const payWallet = String(settings.payWallet || '').trim()
  const payName = String(settings.payName || '').trim()
  const payChannel = String(settings.payChannel || '').trim()

  useEffect(() => {
    if (!file) {
      setPreview('')
      return () => {}
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 4000)
    return () => clearTimeout(t)
  }, [msg])

  function openSheet(pkg) {
    setSelected(pkg)
    setPayerNumber('')
    setFile(null)
    setErr('')
  }

  function closeSheet() {
    setSelected(null)
    setPayerNumber('')
    setFile(null)
    setErr('')
  }

  async function copyWallet() {
    if (!payWallet) return
    try {
      await navigator.clipboard.writeText(payWallet)
    } catch (e) {
      try {
        const el = document.createElement('textarea')
        el.value = payWallet
        document.body.appendChild(el)
        el.select()
        document.execCommand('copy')
        document.body.removeChild(el)
      } catch (err) {
        /* ignore */
      }
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  async function submitRequest() {
    if (!selected) return
    const payer = payerNumber.trim()
    if (payer.replace(/\D/g, '').length < 4) {
      setErr('اكتب رقم المحفظة الذي حوّلت منه')
      return
    }
    setBusy(true)
    setErr('')
    setMsg('')
    try {
      let receiptUrl = ''
      if (file) {
        if (file.size > MAX_LOCAL_RECEIPT_BYTES) {
          throw new Error('حجم صورة الإيصال يجب ألا يتجاوز 1 ميجابايت في النسخة المحلية')
        }
        // Local edition: keep the receipt with the request on this device;
        // never call the old remote project-storage endpoint.
        receiptUrl = await fileAsDataUrl(file)
      }
      await db.insertShared(
        'requests',
        {
          type: 'topup',
          userId: user.id,
          userName: profile?.name || user?.displayName || 'مستخدم',
          packageId: selected.id,
          packageName: selected.name || '',
          coins: Number(selected.coins) || 0,
          price: Number(selected.price) || 0,
          payerNumber: payer,
          receiptUrl,
          hasReceipt: !!receiptUrl,
          status: 'pending',
        },
        undefined,
        { groupId: APP_GROUP, visibleTo: 'creator-and-admin' }
      )
      setMsg('تم إرسال طلب الشحن مع بيانات التحويل — بانتظار تأكيد الإدارة')
      closeSheet()
    } catch (e) {
      setErr(e.message || 'تعذر إرسال الطلب')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.9rem)] pb-28 md:pb-10">
      <div className="max-w-4xl mx-auto w-full">
        <h1 className="font-display text-2xl md:text-3xl mb-4">المحفظة</h1>

        <div className="relative overflow-hidden rounded-3xl p-5 md:p-7 mb-6 bg-gradient-to-bl from-violet-600 via-fuchsia-600 to-amber-500 glow-violet">
          <div className="absolute -right-8 -bottom-10 w-44 h-44 rounded-full bg-white/[0.15] blur-2xl" />
          <div className="relative">
            <p className="text-[11px] text-white/70 mb-1">رصيد العملات</p>
            <div className="flex items-end gap-2">
              <Coins size={30} className="text-amber-200 mb-1.5" />
              <span className="font-display text-5xl md:text-6xl leading-none">{fmt(balance)}</span>
            </div>
            <p className="text-xs text-white/70 mt-3">تُستخدم لشحن الغرف وإرسال الهدايا للوكلاء</p>
          </div>
        </div>

        {msg && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-500/[0.15] border border-emerald-400/25 px-3.5 py-2.5 text-xs text-emerald-200">
            <Check size={14} /> {msg}
          </div>
        )}
        {err && !selected && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-rose-500/[0.15] border border-rose-400/25 px-3.5 py-2.5 text-xs text-rose-200">
            <X size={14} /> {err}
          </div>
        )}

        <section className="rounded-3xl border border-amber-300/20 bg-white/[.035] p-4 md:p-5 mb-6">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="font-display text-lg">المستحقات والسحب</h2>
            <span className="text-xs text-amber-200">جنيه مصري</span>
          </div>
          <p className="text-xs text-white/45 mb-3">الرصيد هنا مستقل عن عملات المحفظة، ويعرض المستحقات المعتمدة فقط.</p>
          <p className="text-3xl font-bold text-amber-200 mb-4">{(payout.availableMinor / 100).toLocaleString('ar-EG', { minimumFractionDigits: 2 })} ج.م</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
            <input className="field" type="number" min="1" step="0.01" placeholder="مبلغ السحب بالجنيه" value={payoutAmount} onChange={e => setPayoutAmount(e.target.value)} />
            <select className="field" value={payoutMethod} onChange={e => setPayoutMethod(e.target.value)}>
              <option value="mobile_wallet">محفظة إلكترونية</option>
              <option value="bank_transfer">تحويل بنكي</option>
            </select>
          </div>
          <input className="field w-full mb-2" placeholder="رقم المحفظة أو بيانات الحساب" value={payoutDetails} onChange={e => setPayoutDetails(e.target.value)} />
          <button onClick={requestPayout} disabled={payoutBusy || !apiBase} className="btn-primary w-full py-3 disabled:opacity-40">
            {payoutBusy ? 'جارٍ إرسال الطلب…' : 'طلب سحب المستحقات'}
          </button>
          {!apiBase && <p className="text-[10px] text-amber-200/70 mt-2">السحب غير متاح في البناء المحلي الحالي؛ يلزم إصدار متصل بالسيرفر.</p>}
          {payoutMessage && <p className="text-xs text-white/70 mt-2">{payoutMessage}</p>}
          {payout.withdrawals.length > 0 && <div className="mt-4 space-y-2">
            <p className="text-xs text-white/50">طلبات السحب السابقة</p>
            {payout.withdrawals.map(item => <div key={item._id} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 px-3 py-2 text-xs">
              <span>{(Number(item.amountMinor || 0) / 100).toLocaleString('ar-EG')} ج.م</span>
              <span className="text-white/55">{({ pending: 'قيد المراجعة', approved: 'موافق عليه', rejected: 'مرفوض', paid: 'تم الدفع' })[item.status] || item.status}</span>
            </div>)}
          </div>}
        </section>

        <div className="flex items-center gap-2 mb-3">
          <Sparkles size={16} className="text-amber-300" />
          <h2 className="font-display text-lg">باقات الشحن</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          {pkgs.map((p) => (
            <button
              key={p.id}
              onClick={() => openSheet(p)}
              className="press text-right rounded-3xl border border-white/10 bg-white/5 p-4 transition hover:border-violet-400/40"
            >
              <div className="flex items-center justify-between mb-2">
                <Coins size={16} className="text-amber-300" />
                {p.bonus ? (
                  <span className="text-[9px] rounded-full bg-emerald-500/20 text-emerald-200 px-1.5 py-0.5">
                    +{fmt(p.bonus)}
                  </span>
                ) : null}
              </div>
              <p className="font-display text-xl leading-none">{fmt(p.coins)}</p>
              <p className="text-[11px] text-white/40 mt-1">{p.name || 'عملة'}</p>
              <p className="text-sm font-bold text-white mt-2">{fmt(p.price)} ر.س</p>
            </button>
          ))}
          {pkgs.length === 0 && (
            <p className="col-span-2 md:col-span-4 text-center text-xs text-white/30 py-6">
              لا توجد باقات متاحة حالياً
            </p>
          )}
        </div>

        <p className="text-[11px] text-white/[0.35] leading-relaxed mb-6">{settings.topupNote}</p>

        {myRequests.length > 0 && (
          <>
            <h2 className="font-display text-lg mb-2">طلباتي</h2>
            <div className="space-y-2 mb-8">
              {myRequests.map((r) => (
                <div key={r.id} className="rounded-2xl glass px-3.5 py-3">
                  <div className="flex items-center gap-3">
                    <Clock size={15} className="text-white/40" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">
                        {r.packageName || 'باقة'} · {fmt(r.coins)} عملة
                      </p>
                      <p className="text-[10px] text-white/[0.35]">{timeAgo(r.createdAt)}</p>
                    </div>
                    <span
                      className={`text-[10px] rounded-full px-2 py-1 ${
                        r.status === 'approved'
                          ? 'bg-emerald-500/[0.15] text-emerald-200'
                          : r.status === 'rejected'
                          ? 'bg-rose-500/[0.15] text-rose-200'
                          : 'bg-amber-400/[0.15] text-amber-200'
                      }`}
                    >
                      {r.status === 'approved' ? 'مقبول' : r.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}
                    </span>
                  </div>
                  {(r.payerNumber || r.receiptUrl) && (
                    <div className="flex flex-wrap items-center gap-2 mt-2 ps-7">
                      {r.payerNumber && (
                        <span className="text-[10px] rounded-full bg-white/[0.06] text-white/50 px-2 py-1">
                          من الرقم: <span dir="ltr">{r.payerNumber}</span>
                        </span>
                      )}
                      {r.receiptUrl && (
                        <span className="text-[10px] rounded-full bg-violet-500/[0.15] text-violet-200 px-2 py-1 flex items-center gap-1">
                          <ImageIcon size={10} /> إيصال مُرفق
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        <h2 className="font-display text-lg mb-2">سجل الحركات</h2>
        <div className="space-y-2">
          {rows.length === 0 && (
            <div className="rounded-3xl glass p-8 text-center">
              <Coins size={26} className="mx-auto text-white/20 mb-2" />
              <p className="text-sm text-white/40">لا حركات بعد — اشحن رصيدك وابدأ إرسال الهدايا</p>
            </div>
          )}
          {rows.map((r) => {
            const amount = Number(r.amount) || 0
            const positive = amount >= 0
            return (
              <div key={r.id} className="flex items-center gap-3 rounded-2xl glass px-3.5 py-3">
                <div
                  className={`w-9 h-9 rounded-full grid place-items-center shrink-0 ${
                    positive ? 'bg-emerald-500/[0.15] text-emerald-300' : 'bg-rose-500/[0.15] text-rose-300'
                  }`}
                >
                  {r.kind === 'gift_sent' || r.kind === 'gift_received' ? (
                    <Gift size={15} />
                  ) : positive ? (
                    <ArrowDownLeft size={15} />
                  ) : (
                    <ArrowUpRight size={15} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{KIND_LABEL[r.kind] || 'حركة'}</p>
                  <p className="text-[10px] text-white/[0.35] truncate">
                    {r.note || r.roomName || ''} · {timeAgo(r.createdAt)}
                  </p>
                </div>
                <span className={`text-sm font-bold ${positive ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {positive ? '+' : ''}
                  {fmt(amount)}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={closeSheet}
        >
          <div
            className="w-full md:max-w-md bg-[#100c22] border border-white/10 rounded-t-3xl md:rounded-3xl overflow-y-auto"
            style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 pb-4 border-b border-white/[0.08]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-lg leading-tight">شحن {fmt(selected.coins)} عملة</p>
                  <p className="text-[11px] text-white/45 mt-1">
                    المبلغ المطلوب: <span className="text-amber-200 font-bold">{fmt(selected.price)} ر.س</span>
                  </p>
                </div>
                <button
                  onClick={closeSheet}
                  className="press w-9 h-9 rounded-full bg-white/[0.08] grid place-items-center shrink-0"
                  aria-label="إغلاق"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-2xl border border-amber-300/25 bg-amber-400/[0.07] p-4">
                <div className="flex items-center gap-2 mb-3">
                  <WalletIcon size={15} className="text-amber-300" />
                  <p className="text-xs font-bold text-amber-100">حوّل المبلغ إلى محفظة الإدارة</p>
                </div>

                {payWallet ? (
                  <>
                    <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 flex items-center gap-2">
                      <span dir="ltr" className="flex-1 font-display text-lg tracking-wider text-white truncate">
                        {payWallet}
                      </span>
                      <button
                        onClick={copyWallet}
                        className="press shrink-0 flex items-center gap-1 rounded-lg bg-amber-400/20 text-amber-200 px-2 py-1.5 text-[10px] font-bold"
                      >
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        {copied ? 'تم النسخ' : 'نسخ'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-[11px] text-white/50">
                      {payChannel && (
                        <span className="flex items-center gap-1">
                          <ShieldCheck size={11} className="text-amber-300/70" /> {payChannel}
                        </span>
                      )}
                      {payName && (
                        <span>
                          باسم: <span className="text-white/75">{payName}</span>
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-rose-200 leading-relaxed">
                    لم تُضِف الإدارة رقم المحفظة بعد. يمكنك إرسال الطلب الآن، وسيُطلب منك رقم المحفظة عند توفره —
                    أو تواصل مع الإدارة.
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs text-white/[0.5] mb-1.5 block">
                  الرقم الذي حوّلت منه <span className="text-rose-300">*</span>
                </label>
                <input
                  className="field text-left"
                  dir="ltr"
                  inputMode="tel"
                  placeholder="05xxxxxxxx"
                  value={payerNumber}
                  onChange={(e) => setPayerNumber(e.target.value.replace(/[^\d+\s-]/g, ''))}
                />
                <p className="text-[10px] text-white/30 mt-1">رقم محفظتك أو حسابك الذي أرسلت منه المبلغ</p>
              </div>

              <div>
                <label className="text-xs text-white/[0.5] mb-1.5 block">مرفق التحويل (صورة الإيصال)</label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files && e.target.files[0]
                    if (f) setFile(f)
                    e.target.value = ''
                  }}
                />
                {file && preview ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
                    <img src={preview} alt="الإيصال" className="w-14 h-14 rounded-xl object-cover" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs truncate">{file.name || 'صورة الإيصال'}</p>
                      <p className="text-[10px] text-white/35">{Math.round((file.size || 0) / 1024)} كيلوبايت</p>
                    </div>
                    <button
                      onClick={() => setFile(null)}
                      className="press w-9 h-9 rounded-xl bg-rose-500/[0.15] text-rose-300 grid place-items-center"
                      aria-label="إزالة"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => fileRef.current && fileRef.current.click()}
                    className="press w-full rounded-2xl border border-dashed border-white/20 bg-white/[0.03] py-4 flex flex-col items-center gap-1.5 text-white/45"
                  >
                    <Upload size={18} />
                    <span className="text-xs">ارفع صورة الإيصال من جهازك</span>
                    <span className="text-[10px] text-white/25">اختياري لكنه يسرّع التأكيد</span>
                  </button>
                )}
              </div>

              {err && (
                <div className="flex items-center gap-2 rounded-2xl bg-rose-500/[0.15] border border-rose-400/25 px-3 py-2 text-[11px] text-rose-200">
                  <X size={13} /> {err}
                </div>
              )}

              <button
                onClick={submitRequest}
                disabled={busy}
                className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Coins size={16} />}
                {busy ? 'جارٍ الإرسال…' : 'إرسال الطلب للإدارة'}
              </button>
              <p className="text-[10px] text-white/25 text-center leading-relaxed flex items-center justify-center gap-1">
                <Headphones size={11} /> تُضاف العملات بعد مراجعة الإدارة لبيانات التحويل
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
