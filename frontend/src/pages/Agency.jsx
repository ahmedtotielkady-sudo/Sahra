import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, BadgeCheck, Building2, Loader2, Save, Check, X, Phone, Wallet,
  MapPin, Radio, Coins, Crown, Sparkles, ImageIcon, Trash2, Hourglass, Info,
} from 'lucide-react'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import {
  useAuthUser, useIsOwner, useMyProfile, useWallet, roleOf, ROLE_LABEL, APP_GROUP, fmt,
} from '../hooks/useApp'

const STATUS_META = {
  pending: { label: 'قيد مراجعة الإدارة', cls: 'bg-amber-400/[0.15] border-amber-300/30 text-amber-200', Icon: Hourglass },
  active: { label: 'وكالة مفعّلة', cls: 'bg-emerald-500/[0.15] border-emerald-400/30 text-emerald-200', Icon: BadgeCheck },
  suspended: { label: 'وكالة موقوفة', cls: 'bg-rose-500/[0.15] border-rose-400/30 text-rose-200', Icon: X },
}

function newCode() {
  return 'AG-' + (1000 + Math.floor(Math.random() * 9000))
}

export default function Agency() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = useIsOwner()
  const { profile } = useMyProfile()
  const { balance } = useWallet()
  const role = roleOf(profile, isOwner)
  const isAgent = role === 'agent' || role === 'owner'

  const { data: agencyRows, loading } = useLiveShared('agencies', {
    filters: { ownerId: user?.id || '__none__' },
    order: '-createdAt',
  })

  const agency = useMemo(
    () => (agencyRows || []).find((r) => r.ownerId === user?.id) || null,
    [agencyRows, user && user.id]
  )

  const [stats, setStats] = useState({ rooms: 0, giftCoins: 0 })
  useEffect(() => {
    if (!user) return
    let alive = true
    ;(async () => {
      try {
        const [rooms, coins] = await Promise.all([
          db.countShared('rooms', { hostId: user.id }),
          db.sumShared('wallet', 'amount', { userId: user.id, kind: 'gift_received' }),
        ])
        if (alive) setStats({ rooms: rooms || 0, giftCoins: coins || 0 })
      } catch (e) {
        /* ignore */
      }
    })()
    return () => {
      alive = false
    }
  }, [user && user.id, profile && profile.role])

  /* ── agent contact data (lives on the profile row) ─────────── */
  const [phone, setPhone] = useState('')
  const [walletNumber, setWalletNumber] = useState('')
  useEffect(() => {
    if (!profile) return
    setPhone(profile.phone || '')
    setWalletNumber(profile.walletNumber || '')
  }, [profile && profile.id, profile && profile.phone, profile && profile.walletNumber])

  /* ── agency form ──────────────────────────────────────────── */
  const [ag, setAg] = useState({ name: '', about: '', city: '', contactPhone: '', logoUrl: '' })
  useEffect(() => {
    if (!agency) return
    setAg({
      name: agency.name || '',
      about: agency.about || '',
      city: agency.city || '',
      contactPhone: agency.contactPhone || '',
      logoUrl: agency.logoUrl || '',
    })
  }, [agency && agency.id, agency && agency.name, agency && agency.about, agency && agency.city, agency && agency.contactPhone, agency && agency.logoUrl])

  const [busy, setBusy] = useState('')
  const busyRef = useRef(false)
  const [notice, setNotice] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(t)
  }, [notice])

  async function run(key, fn) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(key)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(e.message || 'تعذر تنفيذ العملية')
    } finally {
      busyRef.current = false
      setBusy('')
    }
  }

  const profileId = (profile && profile.id) || (user ? 'u_' + user.id : '')

  function saveContact() {
    if (!user) return
    run('contact', async () => {
      await db.updateShared('profiles', profileId, {
        phone: phone.trim(),
        walletNumber: walletNumber.trim(),
      })
      setNotice('تم حفظ بيانات الوكيل')
    })
  }

  function createAgency() {
    if (!ag.name.trim()) {
      setErr('اكتب اسم الوكالة')
      return
    }
    run('create', async () => {
      // Recheck persisted local data before creating, in case the live list
      // has not refreshed yet or the button was tapped twice quickly.
      const existing = await db.selectShared('agencies', {
        filters: { ownerId: user.id },
        limit: 1,
      })
      if (existing?.length) {
        setNotice('لديك وكالة مسجلة بالفعل')
        return
      }
      await db.insertShared(
        'agencies',
        {
          ownerId: user.id,
          ownerName: (profile && profile.name) || user.displayName || 'وكيل',
          name: ag.name.trim().slice(0, 40),
          about: ag.about.trim().slice(0, 500),
          city: ag.city.trim().slice(0, 60),
          contactPhone: (ag.contactPhone.trim() || phone.trim()).slice(0, 30),
          logoUrl: ag.logoUrl.trim().slice(0, 500),
          code: newCode(),
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        undefined,
        { groupId: APP_GROUP, visibleTo: 'creator-and-admin' }
      )
      setNotice('تم إرسال الوكالة للمراجعة — ستُفعّل بعد موافقة الإدارة')
    })
  }

  function saveAgency() {
    if (!agency) return
    if (!ag.name.trim()) {
      setErr('اكتب اسم الوكالة')
      return
    }
    run('save', async () => {
      await db.updateShared('agencies', agency.id, {
        name: ag.name.trim().slice(0, 40),
        about: ag.about.trim().slice(0, 500),
        city: ag.city.trim().slice(0, 60),
        contactPhone: ag.contactPhone.trim().slice(0, 30),
        logoUrl: ag.logoUrl.trim().slice(0, 500),
      })
      setNotice('تم تحديث بيانات الوكالة')
    })
  }

  function removeAgency() {
    if (!agency) return
    if (!window.confirm('إلغاء الوكالة وحذف بياناتها؟')) return
    run('remove', async () => {
      await db.deleteShared('agencies', agency.id)
      setNotice('تم حذف الوكالة')
    })
  }

  function requestAgent() {
    if (!user) return
    run('request', async () => {
      // Keep one pending agent request per local account.
      const existing = await db.selectShared('requests', {
        filters: { type: 'agent', userId: user.id, status: 'pending' },
        limit: 1,
      })
      if (existing?.length) {
        setNotice('طلبك موجود بالفعل وقيد مراجعة الإدارة')
        return
      }
      await db.insertShared(
        'requests',
        {
          type: 'agent',
          userId: user.id,
          userName: (profile && profile.name) || 'مستخدم',
          status: 'pending',
        },
        undefined,
        { groupId: APP_GROUP, visibleTo: 'creator-and-admin' }
      )
      setNotice('تم إرسال طلب الانضمام لفريق الوكلاء')
    })
  }

  // Unknown or legacy status values should never break the agency screen.
  const status = agency ? (STATUS_META[agency.status] || STATUS_META.pending) : null

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.9rem)] pb-28 md:pb-10">
      <div className="max-w-3xl mx-auto w-full">
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={() => navigate('/profile')}
            className="press w-10 h-10 rounded-full bg-white/[0.08] grid place-items-center md:hidden"
            aria-label="رجوع"
          >
            <ArrowRight size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl md:text-3xl flex items-center gap-2">
              <Building2 size={22} className="text-amber-300" />
              الوكيل والوكالة
            </h1>
            <p className="text-[11px] text-white/40">بياناتك كوالكيل وإنشاء وكالتك وإدارتها</p>
          </div>
        </div>

        {notice && (
          <div className="mb-3 flex items-center gap-2 rounded-2xl bg-emerald-500/[0.15] border border-emerald-400/25 px-3.5 py-2.5 text-xs text-emerald-200">
            <Check size={14} /> {notice}
          </div>
        )}
        {err && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-rose-500/[0.15] border border-rose-400/25 px-3.5 py-2.5 text-xs text-rose-200">
            <span>{err}</span>
            <button onClick={() => setErr('')} aria-label="إغلاق">
              <X size={13} />
            </button>
          </div>
        )}

        {!isAgent ? (
          <div className="rounded-3xl glass p-5">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-11 h-11 rounded-2xl bg-violet-500/20 grid place-items-center shrink-0">
                <Sparkles size={19} className="text-violet-300" />
              </div>
              <div>
                <p className="text-sm font-bold">أنت لست وكيلاً بعد</p>
                <p className="text-[11px] text-white/45 leading-relaxed mt-1">
                  صفحة الوكيل والوكالة تُفتح بعد موافقة الإدارة على طلب الوكيل. أرسل طلبك الآن وستصلك الموافقة من
                  مالك التطبيق، وبعدها تستطيع إنشاء وكالتك وبياناتها.
                </p>
              </div>
            </div>
            <button
              onClick={requestAgent}
              disabled={busy === 'request'}
              className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {busy === 'request' ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              إرسال طلب وكيل
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* ── agent identity + stats ─────────────────── */}
            <div className="rounded-3xl glass p-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-600 grid place-items-center text-xl font-bold shrink-0">
                  {profile?.avatarUrl ? (
                    <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    ((profile && profile.name) || 'و').slice(0, 1)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg truncate">{(profile && profile.name) || 'وكيل'}</p>
                  <span className="inline-flex items-center gap-1 text-[10px] mt-1 rounded-full px-2 py-0.5 bg-violet-500/25 text-violet-100">
                    {isOwner ? <Crown size={11} /> : <BadgeCheck size={11} />}
                    {ROLE_LABEL[role]}
                  </span>
                  {agency && (
                    <span className="ms-1.5 text-[10px] rounded-full px-2 py-0.5 bg-white/[0.08] text-white/60">
                      {agency.name}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-4">
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 text-center">
                  <Radio size={15} className="mx-auto text-emerald-300 mb-1" />
                  <p className="text-sm font-bold">{fmt(stats.rooms)}</p>
                  <p className="text-[10px] text-white/40">غرفة أدرتها</p>
                </div>
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 text-center">
                  <Coins size={15} className="mx-auto text-amber-300 mb-1" />
                  <p className="text-sm font-bold">{fmt(stats.giftCoins)}</p>
                  <p className="text-[10px] text-white/40">عملات من الهدايا</p>
                </div>
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 text-center">
                  <Wallet size={15} className="mx-auto text-violet-300 mb-1" />
                  <p className="text-sm font-bold">{fmt(balance)}</p>
                  <p className="text-[10px] text-white/40">رصيدي</p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-white/45 mb-1.5 flex items-center gap-1.5">
                    <Phone size={12} /> رقم التواصل
                  </label>
                  <input
                    className="field text-left"
                    dir="ltr"
                    inputMode="tel"
                    placeholder="01xxxxxxxxx"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/45 mb-1.5 flex items-center gap-1.5">
                    <Wallet size={12} /> محفظة استلام المستحقات
                  </label>
                  <input
                    className="field text-left"
                    dir="ltr"
                    inputMode="tel"
                    placeholder="01xxxxxxxxx"
                    value={walletNumber}
                    onChange={(e) => setWalletNumber(e.target.value)}
                  />
                </div>
              </div>

              <button
                onClick={saveContact}
                disabled={busy === 'contact'}
                className="btn-ghost w-full mt-3 py-2.5 text-sm flex items-center justify-center gap-2"
              >
                {busy === 'contact' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                حفظ بيانات الوكيل
              </button>
              <p className="text-[10px] text-white/30 mt-2 leading-relaxed">
                رقم التواصل ومحفظة المستحقات تظهر لمالك التطبيق فقط، ولا يراها بقية المستخدمين.
              </p>
            </div>

            {/* ── agency ─────────────────────────────────── */}
            {loading && !agency ? (
              <div className="rounded-3xl glass p-5 grid place-items-center py-10">
                <Loader2 size={20} className="animate-spin text-violet-300" />
              </div>
            ) : agency ? (
              <div className="rounded-3xl glass p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Building2 size={17} className="text-amber-300" />
                  <p className="text-sm font-bold flex-1">وكالتي</p>
                  <span className={`chip border ${status.cls}`}>
                    <status.Icon size={11} /> {status.label}
                  </span>
                </div>

                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden bg-white/[0.06] border border-white/10 grid place-items-center shrink-0">
                    {ag.logoUrl ? (
                      <img src={ag.logoUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={18} className="text-white/30" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{agency.name}</p>
                    <p className="text-[10px] text-white/40">
                      كود الوكالة: <span dir="ltr" className="text-amber-200 font-bold">{agency.code || '—'}</span>
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">اسم الوكالة</label>
                    <input
                      className="field"
                      value={ag.name}
                      onChange={(e) => setAg({ ...ag, name: e.target.value })}
                      placeholder="اسم الوكالة"
                      maxLength={40}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-white/45 mb-1.5 block flex items-center gap-1.5">
                        <MapPin size={12} /> المدينة
                      </label>
                      <input
                        className="field"
                        value={ag.city}
                        onChange={(e) => setAg({ ...ag, city: e.target.value })}
                        placeholder="المدينة"
                        maxLength={60}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/45 mb-1.5 block flex items-center gap-1.5">
                        <Phone size={12} /> هاتف الوكالة
                      </label>
                      <input
                        className="field text-left"
                        dir="ltr"
                        inputMode="tel"
                        value={ag.contactPhone}
                        onChange={(e) => setAg({ ...ag, contactPhone: e.target.value })}
                        placeholder="01xxxxxxxxx"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">شعار الوكالة (رابط صورة)</label>
                    <input
                      className="field text-left"
                      dir="ltr"
                      value={ag.logoUrl}
                      onChange={(e) => setAg({ ...ag, logoUrl: e.target.value })}
                      placeholder="https://…"
                      maxLength={500}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">نبذة عن الوكالة</label>
                    <textarea
                      className="field min-h-[90px]"
                      value={ag.about}
                      onChange={(e) => setAg({ ...ag, about: e.target.value })}
                      placeholder="مجال الوكالة، عدد الوكلاء، نشاطها…"
                      maxLength={500}
                    />
                  </div>
                </div>

                <div className="flex gap-2 mt-3">
                  <button
                    onClick={saveAgency}
                    disabled={busy === 'save'}
                    className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2"
                  >
                    {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    حفظ بيانات الوكالة
                  </button>
                  <button
                    onClick={removeAgency}
                    disabled={busy === 'remove'}
                    className="press px-3 rounded-2xl bg-rose-500/[0.15] text-rose-200 grid place-items-center"
                    aria-label="حذف الوكالة"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl glass p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Building2 size={17} className="text-amber-300" />
                  <p className="text-sm font-bold">إنشاء وكالة</p>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">اسم الوكالة</label>
                    <input
                      className="field"
                      value={ag.name}
                      onChange={(e) => setAg({ ...ag, name: e.target.value })}
                      placeholder="مثال: وكالة الأصوات الذهبية"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-white/45 mb-1.5 block flex items-center gap-1.5">
                        <MapPin size={12} /> المدينة
                      </label>
                      <input
                        className="field"
                        value={ag.city}
                        onChange={(e) => setAg({ ...ag, city: e.target.value })}
                        placeholder="المدينة"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/45 mb-1.5 block flex items-center gap-1.5">
                        <Phone size={12} /> هاتف الوكالة
                      </label>
                      <input
                        className="field text-left"
                        dir="ltr"
                        inputMode="tel"
                        value={ag.contactPhone}
                        onChange={(e) => setAg({ ...ag, contactPhone: e.target.value })}
                        placeholder="01xxxxxxxxx"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">شعار الوكالة (رابط صورة)</label>
                    <input
                      className="field text-left"
                      dir="ltr"
                      value={ag.logoUrl}
                      onChange={(e) => setAg({ ...ag, logoUrl: e.target.value })}
                      placeholder="https://…"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-white/45 mb-1.5 block">نبذة عن الوكالة</label>
                    <textarea
                      className="field min-h-[90px]"
                      value={ag.about}
                      onChange={(e) => setAg({ ...ag, about: e.target.value })}
                      placeholder="مجال الوكالة ونشاطها"
                    />
                  </div>
                </div>
                <button
                  onClick={createAgency}
                  disabled={busy === 'create'}
                  className="btn-gold w-full mt-3 py-2.5 text-sm flex items-center justify-center gap-2"
                >
                  {busy === 'create' ? <Loader2 size={15} className="animate-spin" /> : <Building2 size={15} />}
                  إنشاء الوكالة
                </button>
                <p className="text-[10px] text-white/30 mt-2 leading-relaxed">
                  بعد الإرسال تكون الوكالة قيد المراجعة حتى يفعّلها مالك التطبيق. بياناتها تظهر لك وللمالك فقط.
                </p>
              </div>
            )}

            <div className="rounded-3xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-start gap-2.5">
              <Info size={14} className="text-violet-300 mt-0.5 shrink-0" />
              <p className="text-[11px] text-white/40 leading-relaxed">
                الوكيل يدير غرفه الخاصة ويستقبل حصة الهدايا. الوكالة تجمع بيانات النشاط ورقم التواصل ومحفظة المستحقات،
                وصلاحيات المنصة كاملة تبقى لمالك التطبيق وحده.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
