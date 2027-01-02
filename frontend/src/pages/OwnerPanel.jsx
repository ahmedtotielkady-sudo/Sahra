import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ShieldCheck, Users, Radio, Gift, Settings as SettingsIcon, Coins, MessageCircle,
  Check, X, Loader2, Trash2, Crown, Ban, BadgeCheck, Plus, Save, Lock, Unlock,
  ArrowRight, Inbox, Megaphone, Wallet as WalletIcon, ImageIcon, Building2,
  Globe2, Phone as PhoneIcon,
} from 'lucide-react'
import { auth } from '../lib/auth'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import { useAuthUser, useSettings, APP_GROUP, fmt, timeAgo } from '../hooks/useApp'
import { getHeaders } from '../lib/_headers'
import { sdkFetch } from '../lib/_fetch'
import { throwFromResponse } from '../lib/_errors'

const TABS = [
  { id: 'overview', label: 'نظرة عامة', icon: ShieldCheck },
  { id: 'rooms', label: 'الغرف', icon: Radio },
  { id: 'users', label: 'المستخدمون', icon: Users },
  { id: 'agencies', label: 'الوكلاء والوكالات', icon: Building2 },
  { id: 'requests', label: 'الطلبات', icon: Inbox },
  { id: 'gifts', label: 'الهدايا', icon: Gift },
  { id: 'packages', label: 'باقات الشحن', icon: Coins },
  { id: 'settings', label: 'الإعدادات', icon: SettingsIcon },
]

function Stat({ icon: Icon, label, value, tone = 'violet' }) {
  const tones = {
    violet: 'from-violet-500/25 to-fuchsia-500/10 text-violet-200',
    amber: 'from-amber-400/25 to-orange-400/10 text-amber-200',
    emerald: 'from-emerald-400/20 to-teal-400/10 text-emerald-200',
    rose: 'from-rose-500/20 to-pink-500/10 text-rose-200',
  }
  return (
    <div className={`rounded-3xl border border-white/10 bg-gradient-to-br ${tones[tone]} p-4`}>
      <Icon size={17} className="mb-2 opacity-80" />
      <p className="font-display text-2xl leading-none">{value}</p>
      <p className="text-[11px] text-white/[0.45] mt-1">{label}</p>
    </div>
  )
}

export default function OwnerPanel() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const { settings } = useSettings()

  const [tab, setTab] = useState('overview')
  const [stats, setStats] = useState({ messages: 0, coins: 0, giftMsgs: 0 })
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [err, setErr] = useState('')

  const { data: profileRows } = useLiveShared('profiles', { order: '-createdAt' })
  const profiles = profileRows || []
  const { data: roomRows } = useLiveShared('rooms', { order: '-createdAt' })
  const rooms = roomRows || []
  const { data: reqRows } = useLiveShared('requests', { order: '-createdAt', limit: 200 })
  const requests = reqRows || []
  const [gifts, setGifts] = useState([])
  const [packages, setPackages] = useState([])
  const { data: walletRows } = useLiveShared('wallet', { limit: 800 })
  const { data: agencyRows } = useLiveShared('agencies', { order: '-createdAt' })
  const agencies = agencyRows || []

  const coinsByUser = useMemo(() => {
    const map = {}
    ;(walletRows || []).forEach((r) => {
      if (!r.userId) return
      map[r.userId] = (map[r.userId] || 0) + (Number(r.amount) || 0)
    })
    return map
  }, [walletRows])

  const agenciesByOwner = useMemo(() => {
    const map = {}
    agencies.forEach((a) => {
      if (a.ownerId) map[a.ownerId] = a
    })
    return map
  }, [agencies])

  const [form, setForm] = useState(null)
  const [grantAmount, setGrantAmount] = useState('')
  const [newGift, setNewGift] = useState({ name: '', emoji: '🎁', price: '20' })
  const [newPkg, setNewPkg] = useState({ name: '', coins: '', price: '', bonus: '' })
  const [edit, setEdit] = useState({})
  const [serverTopups, setServerTopups] = useState([])
  const [serverUsers, setServerUsers] = useState([])
  const [serverAgencies, setServerAgencies] = useState([])
  const [serverHosts, setServerHosts] = useState([])
  const [serverRooms, setServerRooms] = useState([])
  const [legacyTargets, setLegacyTargets] = useState({})
  const [legacyReasons, setLegacyReasons] = useState({})

  useEffect(() => {
    if (!isOwner) return () => {}
    let alive = true
    const loadOverview = async () => {
      try {
        const res = await sdkFetch('/api/admin/overview', { headers: getHeaders() }, { route: 'admin/overview' })
        if (!res.ok) await throwFromResponse(res, 'Admin overview failed', 'admin/overview')
        const data = await res.json()
        if (alive) setStats({
          messages: Number(data.messages?.total) || 0,
          coins: Number(data.wallet?.totalBalance) || 0,
          giftMsgs: Number(data.messages?.gifts) || 0,
        })
      } catch (e) {
        if (alive) setErr(e.message || 'تعذر تحميل إحصائيات لوحة المالك')
      }
    }
    void loadOverview()
    const timer = setInterval(loadOverview, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadGifts = async () => {
      try {
        const res = await sdkFetch('/api/admin/gifts', { headers: getHeaders() }, { route: 'admin/gifts' })
        if (!res.ok) await throwFromResponse(res, 'Gift catalog load failed', 'admin/gifts')
        const data = await res.json()
        if (alive) setGifts(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل الهدايا') }
    }
    void loadGifts()
    const timer = setInterval(loadGifts, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadPackages = async () => {
      try {
        const res = await sdkFetch('/api/admin/packages', { headers: getHeaders() }, { route: 'admin/packages' })
        if (!res.ok) await throwFromResponse(res, 'Package list failed', 'admin/packages')
        const data = await res.json()
        if (alive) setPackages(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل الباقات') }
    }
    void loadPackages()
    const timer = setInterval(loadPackages, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadAgencies = async () => {
      try {
        const res = await sdkFetch('/api/admin/agencies', { headers: getHeaders() }, { route: 'admin/agencies' })
        if (!res.ok) await throwFromResponse(res, 'Server agencies load failed', 'admin/agencies')
        const data = await res.json()
        if (alive) setServerAgencies(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل وكالات السيرفر') }
    }
    void loadAgencies()
    const timer = setInterval(loadAgencies, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadRooms = async () => {
      try {
        const res = await sdkFetch('/api/admin/rooms?limit=200', { headers: getHeaders() }, { route: 'admin/rooms' })
        if (!res.ok) await throwFromResponse(res, 'Server rooms load failed', 'admin/rooms')
        const data = await res.json()
        if (alive) setServerRooms(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل غرف السيرفر') }
    }
    void loadRooms()
    const timer = setInterval(loadRooms, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadHosts = async () => {
      try {
        const res = await sdkFetch('/api/admin/hosts', { headers: getHeaders() }, { route: 'admin/hosts' })
        if (!res.ok) await throwFromResponse(res, 'Server host applications load failed', 'admin/hosts')
        const data = await res.json()
        if (alive) setServerHosts(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل طلبات المضيفين') }
    }
    void loadHosts()
    const timer = setInterval(loadHosts, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    let alive = true
    const loadUsers = async () => {
      try {
        const res = await sdkFetch('/api/admin/users?limit=100', { headers: getHeaders() }, { route: 'admin/users' })
        if (!res.ok) await throwFromResponse(res, 'Server users load failed', 'admin/users')
        const data = await res.json()
        if (alive) setServerUsers(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل حسابات السيرفر') }
    }
    void loadUsers()
    const timer = setInterval(loadUsers, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return () => {}
    let alive = true
    const load = async () => {
      try {
        const res = await sdkFetch('/api/admin/topups?status=pending', { headers: getHeaders() }, { route: 'admin/topups' })
        if (!res.ok) await throwFromResponse(res, 'Top-up review list failed', 'admin/topups')
        const data = await res.json()
        if (alive) setServerTopups(Array.isArray(data.items) ? data.items : [])
      } catch (error) { if (alive) setErr(error.message || 'تعذر تحميل طلبات الشحن') }
    }
    void load()
    const timer = setInterval(load, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [isOwner])

  async function reviewServerHost(host, decision) {
    await act('host-' + host._id, async () => {
      const res = await sdkFetch('/api/admin/hosts/' + encodeURIComponent(host._id) + '/review', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ decision }),
      }, { route: 'admin/hosts/review' })
      if (!res.ok) await throwFromResponse(res, 'Host review failed', 'admin/hosts/review')
      const data = await res.json()
      setServerHosts(rows => rows.map(row => row._id === host._id ? { ...row, status: data.status, agencyId: data.agencyId || row.agencyId } : row))
      setNotice(decision === 'approve' ? 'تم اعتماد المضيف على السيرفر' : decision === 'reject' ? 'تم رفض طلب المضيف' : decision === 'suspend' ? 'تم إيقاف المضيف' : 'تم إنهاء عمل المضيف')
    })
  }

  async function reviewServerTopup(req, decision) {
    await act('server-topup-' + req.id, async () => {
      const res = await sdkFetch('/api/admin/topups/' + encodeURIComponent(req.id) + '/review', { method: 'POST', headers: getHeaders(), body: JSON.stringify({ decision }) }, { route: 'admin/topups/review' })
      if (!res.ok) await throwFromResponse(res, 'Top-up review failed', 'admin/topups/review')
      setServerTopups(current => current.filter(item => item.id !== req.id))
      setNotice(decision === 'approved' ? 'تم اعتماد الشحن وإضافة العملات من السيرفر' : 'تم رفض طلب الشحن')
    })
  }
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(t)
  }, [notice])

  if (!isOwner) {
    return (
      <div className="flex-1 min-h-0 grid place-items-center px-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/[0.15] grid place-items-center mb-4">
            <Lock size={26} className="text-rose-300" />
          </div>
          <p className="font-display text-xl mb-1">هذه الصفحة للمالك فقط</p>
          <p className="text-sm text-white/40 mb-5">
            لوحة التحكم متاحة لحساب مالك التطبيق فقط، وغير ظاهرة للمستخدمين ولا للوكلاء.
          </p>
          <button onClick={() => navigate('/')} className="btn-primary px-5 py-2.5 text-sm">
            رجوع للغرف
          </button>
        </div>
      </div>
    )
  }

  async function act(key, fn) {
    setBusy(key)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(e.message || 'تعذر تنفيذ العملية')
    } finally {
      setBusy('')
    }
  }

  async function approveAgent(_req) {
    setErr('اعتماد الوكلاء متوقف مؤقتاً حتى يكتمل ربط طلبات الوكالات بالسيرفر.')
  }

  async function rejectReq(_req) {
    setErr('تعديل طلبات الوكالات متوقف مؤقتاً حتى تنتقل إدارتها إلى السيرفر.')
  }

  async function setRole(profile, role) {
    if (role === 'agent') {
      setErr('ترقية الوكيل غير متاحة مؤقتاً حتى يكتمل ربط نظام الوكالات بالسيرفر.')
      return
    }
    const linked = serverUsers.find(row => row.legacyUserId === String(profile.userId))
    if (!linked) {
      setErr('اربط الحساب القديم بحساب السيرفر أولاً قبل تغيير الصلاحية.')
      return
    }
    await act('role-' + profile.id, async () => {
      const res = await sdkFetch('/api/admin/users/' + encodeURIComponent(linked.id) + '/role', {
        method: 'PATCH', headers: getHeaders(),
        body: JSON.stringify({ role, reason: 'تعديل من لوحة المالك بعد ربط الحساب' }),
      }, { route: 'admin/users/role' })
      if (!res.ok) await throwFromResponse(res, 'User role update failed', 'admin/users/role')
      setServerUsers(rows => rows.map(row => row.id === linked.id ? { ...row, role } : row))
      setNotice('تم تحديث صلاحية حساب السيرفر')
    })
  }

  async function toggleBan(profile) {
    const linked = serverUsers.find(row => row.legacyUserId === String(profile.userId))
    if (!linked) {
      setErr('اربط الحساب القديم بحساب السيرفر أولاً قبل الحظر أو فك الحظر.')
      return
    }
    const active = !!profile.banned
    await act('ban-' + profile.id, async () => {
      const res = await sdkFetch('/api/admin/users/' + encodeURIComponent(linked.id) + '/status', {
        method: 'PATCH', headers: getHeaders(),
        body: JSON.stringify({ active, reason: 'تعديل الحالة من لوحة المالك بعد ربط الحساب' }),
      }, { route: 'admin/users/status' })
      if (!res.ok) await throwFromResponse(res, 'User status update failed', 'admin/users/status')
      setServerUsers(rows => rows.map(row => row.id === linked.id ? { ...row, active } : row))
      setNotice(active ? 'تم تفعيل حساب السيرفر' : 'تم إيقاف حساب السيرفر')
    })
  }

  async function setAgencyStatus(a, status) {
    const decision = status === 'active' ? 'approve' : 'suspend'
    await act('agency-' + a._id, async () => {
      const res = await sdkFetch('/api/admin/agencies/' + encodeURIComponent(a._id) + '/review', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ decision }),
      }, { route: 'admin/agencies/review' })
      if (!res.ok) await throwFromResponse(res, 'Agency review failed', 'admin/agencies/review')
      const data = await res.json()
      setServerAgencies(rows => rows.map(row => row._id === a._id ? { ...row, status: data.status } : row))
      setNotice(status === 'active' ? 'تم تفعيل الوكالة على السيرفر' : 'تم إيقاف الوكالة على السيرفر')
    })
  }

  async function removeAgency(_a) {
    setErr('الحذف النهائي غير متاح؛ استخدم إيقاف الوكالة لحفظ سجلها.')
  }

  // country may be changed once by the user — the owner unlocks another change
  async function allowCountry(_p) {
    setErr('تعديل قفل البلد متوقف مؤقتاً حتى يُضاف إلى API السيرفر.')
  }

  async function linkLegacyAccount(profile) {
    const targetUserId = legacyTargets[profile.id]
    const reason = String(legacyReasons[profile.id] || '').trim()
    if (!targetUserId) { setErr('اختر حساب السيرفر المراد ربطه أولاً'); return }
    if (reason.length < 8) { setErr('اكتب سبب مراجعة واضحاً لا يقل عن 8 أحرف'); return }
    await act('link-' + profile.id, async () => {
      const res = await sdkFetch('/api/admin/users/' + encodeURIComponent(targetUserId) + '/link-legacy', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ legacyUserId: String(profile.userId), reason }),
      }, { route: 'admin/users/link-legacy' })
      if (!res.ok) await throwFromResponse(res, 'Legacy account linking failed', 'admin/users/link-legacy')
      const data = await res.json()
      setServerUsers(rows => rows.map(row => row.id === targetUserId ? { ...row, legacyUserId: String(profile.userId) } : row))
      setNotice('تم ربط الحساب القديم بالحساب المحدد على السيرفر')
      setLegacyTargets(rows => ({ ...rows, [profile.id]: '' }))
      setLegacyReasons(rows => ({ ...rows, [profile.id]: '' }))
    })
  }

  async function grantCoins() {
    const amount = parseInt(grantAmount, 10)
    if (!amount || amount < 1 || !form?.userId) return
    await act('grant', async () => {
      const res = await sdkFetch('/api/wallet/adjust', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          userId: String(form.userId),
          amount,
          reason: 'منحة من الإدارة',
          idempotencyKey: 'owner-grant:' + crypto.randomUUID(),
        }),
      }, { route: 'wallet/adjust' })
      if (!res.ok) await throwFromResponse(res, 'Wallet grant failed', 'wallet/adjust')
      setNotice('تم منح العملات وإضافتها إلى سجل المحفظة من السيرفر')
      setForm(null)
      setGrantAmount('')
    })
  }

  async function toggleRoom(_room) {
    setErr('التحكم بحالة الغرف من لوحة المالك متوقف مؤقتاً حتى يُربط بالكامل بالسيرفر.')
  }

  async function removeRoom(_room) {
    setErr('حذف الغرف من لوحة المالك متوقف مؤقتاً حتى يُربط بالكامل بالسيرفر.')
  }

  async function saveGift(g) {
    await act('gift-' + g.id, async () => {
      const res = await sdkFetch('/api/admin/gifts/' + encodeURIComponent(g.id), {
        method: 'PATCH', headers: getHeaders(),
        body: JSON.stringify({
          name: edit[g.id + '-name'] ?? g.name,
          emoji: edit[g.id + '-emoji'] ?? g.emoji,
          price: Number(edit[g.id + '-price'] ?? g.price),
        }),
      }, { route: 'admin/gifts/update' })
      if (!res.ok) await throwFromResponse(res, 'Gift update failed', 'admin/gifts/update')
      const data = await res.json()
      setGifts(rows => rows.map(row => row.id === g.id ? data.gift : row))
      setNotice('تم تحديث الهدية على السيرفر')
    })
  }

  async function toggleGift(g) {
    await act('gift-' + g.id, async () => {
      const res = await sdkFetch('/api/admin/gifts/' + encodeURIComponent(g.id), {
        method: 'PATCH', headers: getHeaders(),
        body: JSON.stringify({ active: g.active === false }),
      }, { route: 'admin/gifts/toggle' })
      if (!res.ok) await throwFromResponse(res, 'Gift status update failed', 'admin/gifts/toggle')
      const data = await res.json()
      setGifts(rows => rows.map(row => row.id === g.id ? data.gift : row))
      setNotice(g.active === false ? 'تم تشغيل الهدية' : 'تم إيقاف الهدية')
    })
  }

  async function removeGift(g) {
    await act('gift-' + g.id, async () => {
      const res = await sdkFetch('/api/admin/gifts/' + encodeURIComponent(g.id), {
        method: 'DELETE', headers: getHeaders(),
      }, { route: 'admin/gifts/delete' })
      if (!res.ok) await throwFromResponse(res, 'Gift delete failed', 'admin/gifts/delete')
      setGifts(rows => rows.map(row => row.id === g.id ? { ...row, active: false } : row))
      setNotice('تم إيقاف الهدية وحفظ سجلها')
    })
  }

  async function addGift() {
    if (!newGift.name.trim()) { setErr('اكتب اسم الهدية'); return }
    const price = Number(newGift.price)
    if (!Number.isSafeInteger(price) || price < 1) { setErr('سعر الهدية يجب أن يكون رقمًا صحيحًا أكبر من صفر'); return }
    await act('add-gift', async () => {
      const res = await sdkFetch('/api/admin/gifts', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ name: newGift.name.trim(), emoji: newGift.emoji || '🎁', price, active: true }),
      }, { route: 'admin/gifts/create' })
      if (!res.ok) await throwFromResponse(res, 'Gift creation failed', 'admin/gifts/create')
      const data = await res.json()
      setGifts(rows => [...rows, data.gift])
      setNewGift({ name: '', emoji: '🎁', price: '20' })
      setNotice('تمت إضافة الهدية على السيرفر')
    })
  }

  // ── recharge packages ────────────────────────────────
  async function addPackage() {
    const coins = parseInt(newPkg.coins, 10)
    const price = parseInt(newPkg.price, 10)
    const bonus = parseInt(newPkg.bonus, 10) || 0
    if (!Number.isSafeInteger(coins) || coins < 1 || !Number.isSafeInteger(price) || price < 1 || bonus < 0) {
      setErr('اكتب عدد العملات والسعر بشكل صحيح')
      return
    }
    await act('add-pkg', async () => {
      const res = await sdkFetch('/api/admin/packages', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({
          name: newPkg.name.trim() || `${coins} عملة`, coins, price, bonus,
          sortOrder: packages.length + 1, active: true,
        }),
      }, { route: 'data/packages/create' })
      if (!res.ok) await throwFromResponse(res, 'Package create failed', 'admin/packages/create')
      const data = await res.json()
      setPackages(rows => [...rows, data.item])
      setNewPkg({ name: '', coins: '', price: '', bonus: '' })
      setNotice('تمت إضافة باقة الشحن على السيرفر')
    })
  }

  async function savePackage(p) {
    await act('pkg-' + p.id, async () => {
      const patch = {
        name: edit[p.id + '-pname'] ?? p.name,
        coins: Number(edit[p.id + '-coins'] ?? p.coins),
        price: Number(edit[p.id + '-price'] ?? p.price),
      }
      const res = await sdkFetch('/api/admin/packages/' + encodeURIComponent(p.id), {
        method: 'PATCH', headers: getHeaders(), body: JSON.stringify(patch),
      }, { route: 'admin/packages/update' })
      if (!res.ok) await throwFromResponse(res, 'Package update failed', 'admin/packages/update')
      const data = await res.json()
      setPackages(rows => rows.map(item => item.id === p.id ? data.item : item))
      setNotice('تم حفظ الباقة على السيرفر')
    })
  }

  async function togglePackage(p) {
    await act('pkg-' + p.id, async () => {
      const res = await sdkFetch('/api/admin/packages/' + encodeURIComponent(p.id), {
        method: 'PATCH', headers: getHeaders(), body: JSON.stringify({ active: p.active === false }),
      }, { route: 'admin/packages/toggle' })
      if (!res.ok) await throwFromResponse(res, 'Package status update failed', 'admin/packages/toggle')
      const data = await res.json()
      setPackages(rows => rows.map(item => item.id === p.id ? data.item : item))
      setNotice(p.active === false ? 'تم تشغيل الباقة' : 'تم إيقاف الباقة')
    })
  }

  async function removePackage(p) {
    await act('pkg-' + p.id, async () => {
      const res = await sdkFetch('/api/admin/packages/' + encodeURIComponent(p.id), {
        method: 'DELETE', headers: getHeaders(),
      }, { route: 'admin/packages/delete' })
      if (!res.ok) await throwFromResponse(res, 'Package delete failed', 'admin/packages/delete')
      setPackages(rows => rows.map(item => item.id === p.id ? { ...item, active: false } : item))
      setNotice('تم إيقاف الباقة وحفظ سجلها')
    })
  }

  async function saveSettings(patch) {
    await act('settings', async () => {
      const res = await sdkFetch('/api/admin/settings', {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(patch),
      }, { route: 'admin/settings' })
      if (!res.ok) await throwFromResponse(res, 'Settings save failed', 'admin/settings')
      setEdit({})
      setNotice('تم حفظ الإعدادات على سيرفر سهرة')
    })
  }

  const pending = serverTopups.length + serverHosts.filter(host => host.status === 'pending').length
  const agents = serverHosts.filter(host => host.status === 'active')

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+0.9rem)] pb-28 md:pb-10">
      <div className="max-w-6xl mx-auto w-full">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => navigate('/')} className="press w-10 h-10 rounded-full bg-white/[0.08] grid place-items-center md:hidden">
            <ArrowRight size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-2xl md:text-3xl flex items-center gap-2">
              <Crown size={22} className="text-amber-300" />
              لوحة تحكم المالك
            </h1>
            <p className="text-[11px] text-white/40">تحكم كامل في التطبيق — مرئية لك فقط</p>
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
            <button onClick={() => setErr('')}>
              <X size={13} />
            </button>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto pb-2 mb-4">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`press shrink-0 flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                tab === id
                  ? 'bg-violet-500/25 text-white ring-1 ring-violet-400/40'
                  : 'bg-white/5 text-white/50 hover:bg-white/10'
              }`}
            >
              <Icon size={14} />
              {label}
              {id === 'requests' && pending.length > 0 && (
                <span className="ms-1 rounded-full bg-amber-400 text-black text-[9px] px-1.5 leading-4">
                  {pending.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat icon={Users} label="مستخدم" value={fmt(serverUsers.length)} tone="violet" />
              <Stat icon={Radio} label="غرفة" value={fmt(serverRooms.length)} tone="emerald" />
              <Stat icon={MessageCircle} label="رسالة" value={fmt(stats.messages)} tone="rose" />
              <Stat icon={Coins} label="عملات متداولة" value={fmt(stats.coins)} tone="amber" />
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div className="rounded-3xl glass p-4">
                <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <BadgeCheck size={15} className="text-violet-300" /> الوكلاء ({fmt(agents.length)})
                </p>
                {agents.length === 0 ? (
                  <p className="text-xs text-white/[0.35]">لا يوجد مضيفون معتمدون على السيرفر بعد.</p>
                ) : (
                  <div className="space-y-1.5">
                    {agents.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex items-center gap-2 text-xs">
                        <span className="w-6 h-6 rounded-full bg-violet-500/25 grid place-items-center text-[10px] font-bold">
                          {(a.name || 'و').slice(0, 1)}
                        </span>
                        <span className="truncate flex-1">{a.name || 'وكيل'}</span>
                        <span className="text-amber-200">{a.publicId || 'مضيف'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl glass p-4">
                <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Inbox size={15} className="text-amber-300" /> طلبات معلّقة ({fmt(pending.length)})
                </p>
                {pending.length === 0 ? (
                  <p className="text-xs text-white/[0.35]">لا طلبات جديدة.</p>
                ) : (
                  <div className="space-y-1.5">
                    {pending.slice(0, 5).map((r) => (
                      <div key={r.id} className="flex items-center gap-2 text-xs">
                        <span className="flex-1 truncate">
                          {r.type === 'topup' ? 'شحن' : 'وكيل'} · {r.userName || 'مستخدم'}
                        </span>
                        <button onClick={() => setTab('requests')} className="text-amber-200 text-[11px]">
                          عرض
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'rooms' && (
          <div className="space-y-2">
            <p className="text-[11px] text-white/40">قائمة الغرف الفعلية من السيرفر. العرض حاليًا للمتابعة فقط؛ إغلاق الغرفة يحتاج تنسيقًا آمنًا مع جلسة الصوت.</p>
            {serverRooms.length === 0 && <p className="text-center text-xs text-white/30 py-8">لا توجد غرف على السيرفر</p>}
            {serverRooms.map(room => (
              <div key={room.id} className="rounded-2xl glass px-3.5 py-3 flex items-center gap-3">
                <span className="text-xl">{room.emoji || '🎙️'}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{room.name}</p>
                  <p className="text-[10px] text-white/[0.45] truncate">{room.ownerName || 'مالك غير معروف'} {room.ownerEmail ? '· ' + room.ownerEmail : ''}</p>
                </div>
                <span className={`text-[10px] rounded-full px-2 py-1 ${room.isActive ? 'bg-emerald-500/15 text-emerald-200' : 'bg-white/10 text-white/50'}`}>{room.isActive ? 'مفتوحة' : 'مغلقة'}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-2">
            {profiles.length === 0 && (
              <p className="text-center text-xs text-white/30 py-8">لا مستخدمين بعد</p>
            )}
            {profiles.map((p) => (
              <div key={p.id} className="rounded-2xl glass px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-violet-500/20 grid place-items-center text-xs font-bold shrink-0">
                    {(p.name || 'م').slice(0, 1)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {p.name || 'مستخدم'}
                      {p.banned && <span className="ms-2 text-[9px] text-rose-300">محظور</span>}
                    </p>
                    <p className="text-[10px] text-white/[0.35] truncate">
                      {p.role === 'agent' ? 'وكيل' : 'مستخدم'} · {fmt(coinsByUser[p.userId] || 0)} عملة
                    </p>
                  </div>
                  {serverUsers.some(row => row.legacyUserId === String(p.userId)) && (
                    <button
                      onClick={() => {
                        const linked = serverUsers.find(row => row.legacyUserId === String(p.userId))
                        setForm({ userId: linked.id, name: p.name })
                        setGrantAmount('')
                      }}
                      className="press px-2.5 py-1.5 rounded-xl bg-amber-400/[0.15] text-amber-200 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Plus size={12} /> عملات
                    </button>
                  )}
                </div>
                {(() => {
                  const linkedUser = serverUsers.find(row => row.legacyUserId === String(p.userId))
                  const candidates = serverUsers.filter(row => !row.legacyUserId)
                  return (
                    <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                      <p className="text-[10px] text-white/45 mb-1.5">ربط الحساب القديم بحساب السيرفر</p>
                      {linkedUser ? (
                        <p className="text-[11px] text-emerald-200">مرتبط بالفعل · {linkedUser.displayName || linkedUser.email || linkedUser.id}</p>
                      ) : (
                        <div className="space-y-2">
                          <select value={legacyTargets[p.id] || ''} onChange={e => setLegacyTargets(rows => ({ ...rows, [p.id]: e.target.value }))} className="w-full rounded-lg bg-black/30 border border-white/10 px-2 py-2 text-xs text-white">
                            <option value="">اختر حساب السيرفر يدوياً</option>
                            {candidates.map(row => <option key={row.id} value={row.id}>{row.displayName || row.email || row.id}</option>)}
                          </select>
                          <input value={legacyReasons[p.id] || ''} onChange={e => setLegacyReasons(rows => ({ ...rows, [p.id]: e.target.value }))} placeholder="سبب مطابقة الحساب ومراجعة الملكية" className="w-full rounded-lg bg-black/30 border border-white/10 px-2 py-2 text-xs text-white" />
                          <button onClick={() => linkLegacyAccount(p)} disabled={busy === 'link-' + p.id || !legacyTargets[p.id]} className="w-full rounded-lg bg-emerald-500/15 text-emerald-200 py-2 text-[11px] font-bold disabled:opacity-40">
                            {busy === 'link-' + p.id ? 'جارٍ الربط...' : 'تأكيد الربط اليدوي'}
                          </button>
                          <p className="text-[9px] text-white/30">لا يتم اختيار الحساب تلقائياً بالاسم، ولا تنتقل العملات أثناء الربط.</p>
                        </div>
                      )}
                    </div>
                  )
                })()}
                <div className="flex gap-1.5 mt-2.5">
                  {p.role === 'agent' ? (
                    <button
                      onClick={() => setRole(p, 'user')}
                      disabled={busy === 'role-' + p.id}
                      className="flex-1 rounded-xl bg-white/[0.06] py-1.5 text-[11px] hover:bg-white/[0.12]"
                    >
                      إرجاع مستخدم
                    </button>
                  ) : (
                    <button
                      onClick={() => setRole(p, 'agent')}
                      disabled={busy === 'role-' + p.id}
                      className="flex-1 rounded-xl bg-violet-500/20 py-1.5 text-[11px] text-violet-100 hover:bg-violet-500/30"
                    >
                      ترقية إلى وكيل
                    </button>
                  )}
                  <button
                    onClick={() => toggleBan(p)}
                    disabled={busy === 'ban-' + p.id}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] flex items-center justify-center gap-1 ${
                      p.banned ? 'bg-emerald-500/[0.15] text-emerald-200' : 'bg-rose-500/[0.15] text-rose-200'
                    }`}
                  >
                    <Ban size={11} /> {p.banned ? 'فك الحظر' : 'حظر'}
                  </button>
                </div>
                <div className="flex items-center gap-2 mt-2 text-[10px] text-white/40">
                  <Globe2 size={11} className="text-emerald-300 shrink-0" />
                  <span className="flex-1 truncate">
                    {p.country ? `البلد: ${p.country}` : 'لم يحدد بلده'}
                    {p.phone ? ` · ${p.phone}` : ''}
                    {agenciesByOwner[p.userId] ? ` · ${agenciesByOwner[p.userId].name}` : ''}
                  </span>
                  {p.country && p.countryLocked !== false && (
                    <button
                      onClick={() => allowCountry(p)}
                      disabled={busy === 'country-' + p.id}
                      className="press rounded-xl bg-emerald-500/[0.15] text-emerald-200 px-2 py-1 font-bold shrink-0"
                    >
                      السماح بتغيير البلد
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'requests' && (
          <div className="space-y-4">
            <section className="space-y-2">
              <h2 className="font-display text-base flex items-center gap-2"><Radio size={16} className="text-violet-300" /> طلبات المضيفين على السيرفر</h2>
              {serverHosts.length === 0 && <p className="text-center text-xs text-white/30 py-4">لا توجد طلبات مضيفين</p>}
              {serverHosts.map(host => (
                <div key={host._id} className="rounded-2xl glass px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{host.displayName || 'مضيف'}</span>
                    <span className="ms-auto text-[10px] text-white/40">{host.publicId}</span>
                  </div>
                  <p className="text-[11px] text-white/50 mt-1">{host.contact || 'بدون وسيلة تواصل'} · {host.requestedMode === 'agency' ? 'تابع لوكالة' : 'مستقل'}</p>
                  <p className="text-[10px] text-white/40 mt-1">الحالة: {host.status}</p>
                  {host.status === 'pending' && <div className="flex gap-2 mt-2">
                    <button onClick={() => reviewServerHost(host, 'approve')} disabled={busy === 'host-' + host._id} className="flex-1 rounded-xl bg-emerald-500/20 text-emerald-200 py-2 text-xs">اعتماد</button>
                    <button onClick={() => reviewServerHost(host, 'reject')} disabled={busy === 'host-' + host._id} className="flex-1 rounded-xl bg-rose-500/[0.15] text-rose-200 py-2 text-xs">رفض</button>
                  </div>}
                  {host.status === 'active' && <button onClick={() => reviewServerHost(host, 'suspend')} disabled={busy === 'host-' + host._id} className="w-full mt-2 rounded-xl bg-amber-400/[0.15] text-amber-200 py-2 text-xs">إيقاف المضيف</button>}
                  {host.status === 'suspended' && <button onClick={() => reviewServerHost(host, 'deactivate')} disabled={busy === 'host-' + host._id} className="w-full mt-2 rounded-xl bg-rose-500/[0.15] text-rose-200 py-2 text-xs">إنهاء عمل المضيف</button>}
                </div>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-base flex items-center gap-2"><Coins size={16} className="text-amber-300" /> طلبات الشحن على السيرفر</h2>
              {serverTopups.length === 0 && <p className="text-center text-xs text-white/30 py-5">لا توجد طلبات شحن معلّقة</p>}
              {serverTopups.map((r) => (
                <div key={r.id} className="rounded-2xl glass px-3.5 py-3">
                  <div className="flex items-center gap-2"><span className="text-sm font-bold">{r.packageName || 'باقة شحن'}</span><span className="ms-auto text-[10px] text-white/35">{timeAgo(r.createdAt)}</span></div>
                  <div className="text-xs text-white/60 mt-1">{fmt(r.coins)} عملة · السعر {fmt(r.price)}</div>
                  <div className="text-[11px] text-white/40 mt-1">رقم التحويل: <span dir="ltr">{r.payerNumber}</span></div>
                  <div className="flex gap-2 mt-3">
                    <button onClick={() => reviewServerTopup(r, 'approved')} disabled={busy === 'server-topup-' + r.id} className="flex-1 rounded-xl bg-emerald-500/20 text-emerald-200 py-2 text-xs flex items-center justify-center gap-1">{busy === 'server-topup-' + r.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={13} />} قبول وإضافة العملات</button>
                    <button onClick={() => reviewServerTopup(r, 'rejected')} disabled={busy === 'server-topup-' + r.id} className="rounded-xl bg-rose-500/[0.15] text-rose-200 px-4 py-2 text-xs">رفض</button>
                  </div>
                </div>
              ))}
            </section>
            <div className="border-t border-white/10 pt-3">
            {requests.length === 0 && (
              <p className="text-center text-xs text-white/30 py-8">لا طلبات</p>
            )}
            {requests.map((r) => (
              <div key={r.id} className="rounded-2xl glass px-3.5 py-3">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] rounded-full bg-white/[0.08] px-2 py-0.5">
                    {r.type === 'topup' ? 'شحن عملات' : 'طلب وكيل'}
                  </span>
                  <span className="text-[10px] text-white/30">{timeAgo(r.createdAt)}</span>
                  <span
                    className={`ms-auto text-[10px] rounded-full px-2 py-0.5 ${
                      r.status === 'approved'
                        ? 'bg-emerald-500/[0.15] text-emerald-200'
                        : r.status === 'rejected'
                        ? 'bg-rose-500/[0.15] text-rose-200'
                        : 'bg-amber-400/[0.15] text-amber-200'
                    }`}
                  >
                    {r.status === 'approved' ? 'مقبول' : r.status === 'rejected' ? 'مرفوض' : 'معلّق'}
                  </span>
                </div>
                <p className="text-sm">
                  {r.userName || 'مستخدم'}
                  {r.type === 'topup' && (
                    <span className="text-white/50">
                      {' '}
                      · {fmt(r.coins)} عملة ({fmt(r.price)} ج.م)
                    </span>
                  )}
                </p>
                {r.type === 'topup' && (r.payerNumber || r.receiptUrl) && (
                  <div className="mt-2 rounded-xl bg-white/[0.04] border border-white/10 p-2.5 space-y-2">
                    {r.payerNumber && (
                      <p className="text-[11px] text-white/60 flex items-center gap-1.5">
                        <WalletIcon size={12} className="text-amber-300" />
                        حوّل من الرقم:{' '}
                        <span dir="ltr" className="text-white font-bold tracking-wide">
                          {r.payerNumber}
                        </span>
                      </p>
                    )}
                    {r.receiptUrl ? (
                      <a
                        href={r.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-violet-500/[0.15] px-2 py-1.5 text-[11px] text-violet-100"
                      >
                        <img
                          src={r.receiptUrl}
                          alt="إيصال التحويل"
                          className="w-9 h-9 rounded-lg object-cover bg-white/10"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                        <span className="flex items-center gap-1">
                          <ImageIcon size={11} /> عرض الإيصال
                        </span>
                      </a>
                    ) : (
                      <p className="text-[10px] text-white/30">لا يوجد إيصال مُرفق</p>
                    )}
                  </div>
                )}
                {r.status === 'pending' && r.type !== 'topup' && (
                  <div className="flex gap-1.5 mt-2.5">
                    <button
                      onClick={() => approveAgent(r)}
                      disabled={busy === 'req-' + r.id}
                      className="flex-1 rounded-xl bg-emerald-500/20 text-emerald-200 py-1.5 text-[11px] flex items-center justify-center gap-1"
                    >
                      {busy === 'req-' + r.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      قبول
                    </button>
                    <button
                      onClick={() => rejectReq(r)}
                      disabled={busy === 'req-' + r.id}
                      className="flex-1 rounded-xl bg-rose-500/[0.15] text-rose-200 py-1.5 text-[11px] flex items-center justify-center gap-1"
                    >
                      <X size={12} /> رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
            </div>
          </div>
        )}

        {tab === 'agencies' && (
          <div className="space-y-3">
            <div className="rounded-3xl glass p-4">
              <p className="text-sm font-semibold mb-1 flex items-center gap-2">
                <Building2 size={15} className="text-amber-300" /> الوكالات ({fmt(serverAgencies.length)})
              </p>
              <p className="text-[11px] text-white/40 leading-relaxed">
                طلبات إنشاء الوكالات تصل هنا. الوكالة المفعّلة يستطيع صاحبها تعديل بياناتها، والبيانات لا تظهر لباقي
                المستخدمين.
              </p>
            </div>

            {serverAgencies.length === 0 && (
              <p className="text-center text-xs text-white/30 py-8">لا وكالات بعد</p>
            )}

            {serverAgencies.map((a) => (
              <div key={a._id} className="rounded-2xl glass px-3.5 py-3">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-sm font-semibold">{a.name || 'وكالة'}</span>
                  <span className="text-[10px] rounded-full bg-white/[0.08] px-2 py-0.5" dir="ltr">
                    {a.publicId || '—'}
                  </span>
                  <span
                    className={`ms-auto text-[10px] rounded-full px-2 py-0.5 ${
                      a.status === 'active'
                        ? 'bg-emerald-500/[0.15] text-emerald-200'
                        : a.status === 'suspended'
                        ? 'bg-rose-500/[0.15] text-rose-200'
                        : 'bg-amber-400/[0.15] text-amber-200'
                    }`}
                  >
                    {a.status === 'active' ? 'مفعّلة' : a.status === 'suspended' ? 'موقوفة' : 'قيد المراجعة'}
                  </span>
                </div>
                <p className="text-[11px] text-white/50">
                  صاحبها: {serverUsers.find(row => row.id === String(a.ownerId))?.displayName || serverUsers.find(row => row.id === String(a.ownerId))?.email || 'حساب غير ظاهر في القائمة الحالية'}
                  {a.contact ? ' · ' + a.contact : ''}
                </p>
                

                <div className="flex gap-1.5 mt-2.5">
                  {a.status !== 'active' && (
                    <button
                      onClick={() => setAgencyStatus(a, 'active')}
                      disabled={busy === 'agency-' + a._id}
                      className="flex-1 rounded-xl bg-emerald-500/20 text-emerald-200 py-1.5 text-[11px] flex items-center justify-center gap-1"
                    >
                      {busy === 'agency-' + a._id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Check size={12} />
                      )}
                      تفعيل
                    </button>
                  )}
                  {a.status !== 'suspended' && (
                    <button
                      onClick={() => setAgencyStatus(a, 'suspended')}
                      disabled={busy === 'agency-' + a._id}
                      className="flex-1 rounded-xl bg-amber-400/[0.15] text-amber-200 py-1.5 text-[11px]"
                    >
                      إيقاف
                    </button>
                  )}
                  <button
                    onClick={() => removeAgency(a)}
                    disabled={busy === 'agency-' + a._id}
                    className="flex-1 rounded-xl bg-rose-500/[0.15] text-rose-200 py-1.5 text-[11px] flex items-center justify-center gap-1"
                  >
                    <Trash2 size={12} /> حذف
                  </button>
                </div>
              </div>
            ))}

            <div className="rounded-3xl glass p-4">
              <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                <BadgeCheck size={15} className="text-violet-300" /> بيانات الوكلاء ({fmt(agents.length)})
              </p>
              {agents.length === 0 ? (
                <p className="text-xs text-white/[0.35]">لا وكلاء بعد.</p>
              ) : (
                <div className="space-y-2">
                  {agents.map((ag) => {
                    const own = agenciesByOwner[ag.userId]
                    const myRooms = rooms.filter((r) => r.hostId === ag.userId).length
                    return (
                      <div key={ag.id} className="rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-violet-500/25 grid place-items-center text-[10px] font-bold shrink-0">
                            {(ag.name || 'و').slice(0, 1)}
                          </span>
                          <span className="text-xs font-semibold flex-1 truncate">{ag.name || 'وكيل'}</span>
                          <span className="text-[10px] text-amber-200">{fmt(coinsByUser[ag.userId] || 0)} عملة</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1 mt-1.5 text-[10px] text-white/40">
                          <span className="flex items-center gap-1">
                            <PhoneIcon size={10} /> {ag.phone || 'لا رقم'}
                          </span>
                          <span className="flex items-center gap-1">
                            <WalletIcon size={10} /> {ag.walletNumber || 'لا محفظة'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Globe2 size={10} /> {ag.country || 'بلا بلد'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Radio size={10} /> {fmt(myRooms)} غرفة
                          </span>
                        </div>
                        {own && (
                          <p className="text-[10px] text-violet-200/70 mt-1">
                            وكالة: {own.name} ({own.status === 'active' ? 'مفعّلة' : own.status === 'suspended' ? 'موقوفة' : 'قيد المراجعة'})
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'gifts' && (
          <div className="space-y-3">
            <div className="rounded-2xl glass p-3.5">
              <p className="text-sm font-semibold mb-2">إضافة هدية</p>
              <div className="flex gap-2">
                <input
                  className="field w-16 text-center"
                  value={newGift.emoji}
                  onChange={(e) => setNewGift({ ...newGift, emoji: e.target.value })}
                  maxLength={3}
                />
                <input
                  className="field flex-1"
                  placeholder="اسم الهدية"
                  value={newGift.name}
                  onChange={(e) => setNewGift({ ...newGift, name: e.target.value })}
                />
                <input
                  className="field w-20 text-center"
                  placeholder="السعر"
                  inputMode="numeric"
                  value={newGift.price}
                  onChange={(e) => setNewGift({ ...newGift, price: e.target.value.replace(/\D/g, '') })}
                />
                <button
                  onClick={addGift}
                  disabled={busy === 'add-gift'}
                  className="btn-primary px-3 grid place-items-center"
                  aria-label="إضافة"
                >
                  {busy === 'add-gift' ? <Loader2 size={15} className="animate-spin" /> : <Plus size={16} />}
                </button>
              </div>
            </div>

            {gifts.map((g) => (
              <div key={g.id} className="rounded-2xl glass px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <input
                    className="field w-14 text-center py-1.5"
                    value={edit[g.id + '-emoji'] ?? g.emoji ?? '🎁'}
                    onChange={(e) => setEdit({ ...edit, [g.id + '-emoji']: e.target.value })}
                    maxLength={3}
                  />
                  <input
                    className="field flex-1 py-1.5"
                    value={edit[g.id + '-name'] ?? g.name ?? ''}
                    onChange={(e) => setEdit({ ...edit, [g.id + '-name']: e.target.value })}
                  />
                  <input
                    className="field w-20 text-center py-1.5"
                    inputMode="numeric"
                    value={edit[g.id + '-price'] ?? g.price ?? 0}
                    onChange={(e) =>
                      setEdit({ ...edit, [g.id + '-price']: e.target.value.replace(/\D/g, '') })
                    }
                  />
                  <button
                    onClick={() => saveGift(g)}
                    disabled={busy === 'gift-' + g.id}
                    className="press w-9 h-9 rounded-xl bg-violet-500/20 text-violet-100 grid place-items-center"
                    aria-label="حفظ"
                  >
                    <Save size={14} />
                  </button>
                  <button
                    onClick={() => toggleGift(g)}
                    className={`press w-9 h-9 rounded-xl grid place-items-center ${
                      g.active === false ? 'bg-white/[0.08] text-white/40' : 'bg-emerald-500/[0.15] text-emerald-300'
                    }`}
                    aria-label="تشغيل/إيقاف"
                  >
                    {g.active === false ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                  <button
                    onClick={() => removeGift(g)}
                    className="press w-9 h-9 rounded-xl bg-rose-500/[0.15] text-rose-300 grid place-items-center"
                    aria-label="حذف"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'packages' && (
          <div className="space-y-3">
            <div className="rounded-2xl glass p-3.5">
              <p className="text-sm font-semibold mb-2">باقة شحن جديدة</p>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <input
                  className="field"
                  placeholder="اسم الباقة"
                  value={newPkg.name}
                  onChange={(e) => setNewPkg({ ...newPkg, name: e.target.value })}
                />
                <input
                  className="field text-center"
                  placeholder="عدد العملات"
                  inputMode="numeric"
                  value={newPkg.coins}
                  onChange={(e) => setNewPkg({ ...newPkg, coins: e.target.value.replace(/\D/g, '') })}
                />
                <input
                  className="field text-center"
                  placeholder="السعر (ج.م)"
                  inputMode="numeric"
                  value={newPkg.price}
                  onChange={(e) => setNewPkg({ ...newPkg, price: e.target.value.replace(/\D/g, '') })}
                />
                <input
                  className="field text-center"
                  placeholder="هدية إضافية"
                  inputMode="numeric"
                  value={newPkg.bonus}
                  onChange={(e) => setNewPkg({ ...newPkg, bonus: e.target.value.replace(/\D/g, '') })}
                />
              </div>
              <button
                onClick={addPackage}
                disabled={busy === 'add-pkg'}
                className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
              >
                {busy === 'add-pkg' ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                إضافة الباقة
              </button>
            </div>

            {packages.length === 0 && (
              <p className="text-center text-xs text-white/30 py-6">
                لا باقات — أضف باقة ليتمكن المستخدمون من شحن المحفظة
              </p>
            )}

            {packages.map((p) => (
              <div key={p.id} className="rounded-2xl glass px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <input
                    className="field flex-1 py-1.5"
                    value={edit[p.id + '-pname'] ?? p.name ?? ''}
                    onChange={(e) => setEdit({ ...edit, [p.id + '-pname']: e.target.value })}
                  />
                  <input
                    className="field w-[74px] text-center py-1.5"
                    inputMode="numeric"
                    value={edit[p.id + '-coins'] ?? p.coins ?? 0}
                    onChange={(e) =>
                      setEdit({ ...edit, [p.id + '-coins']: e.target.value.replace(/\D/g, '') })
                    }
                  />
                  <input
                    className="field w-[70px] text-center py-1.5"
                    inputMode="numeric"
                    value={edit[p.id + '-price'] ?? p.price ?? 0}
                    onChange={(e) =>
                      setEdit({ ...edit, [p.id + '-price']: e.target.value.replace(/\D/g, '') })
                    }
                  />
                  <button
                    onClick={() => savePackage(p)}
                    disabled={busy === 'pkg-' + p.id}
                    className="press w-9 h-9 rounded-xl bg-violet-500/20 text-violet-100 grid place-items-center shrink-0"
                    aria-label="حفظ"
                  >
                    <Save size={14} />
                  </button>
                  <button
                    onClick={() => togglePackage(p)}
                    disabled={busy === 'pkg-' + p.id}
                    className={`press w-9 h-9 rounded-xl grid place-items-center shrink-0 ${
                      p.active === false ? 'bg-white/[0.08] text-white/40' : 'bg-emerald-500/[0.15] text-emerald-300'
                    }`}
                    aria-label="تشغيل/إيقاف"
                  >
                    {p.active === false ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                  <button
                    onClick={() => removePackage(p)}
                    disabled={busy === 'pkg-' + p.id}
                    className="press w-9 h-9 rounded-xl bg-rose-500/[0.15] text-rose-300 grid place-items-center shrink-0"
                    aria-label="حذف"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}

            <p className="text-[10px] text-white/25 leading-relaxed">
              الباقة تظهر للمستخدمين في صفحة المحفظة. طلب الشحن يصل إليك في تبويب الطلبات لتأكيده فتُضاف العملات.
            </p>
          </div>
        )}

        {tab === 'settings' && (
          <div className="rounded-3xl glass p-4 space-y-4 max-w-2xl">
            <div>
              <label className="text-xs text-white/[0.45] mb-1.5 block flex items-center gap-1.5">
                <Megaphone size={12} /> اسم التطبيق
              </label>
              <input
                className="field"
                value={edit.appName ?? settings.appName}
                onChange={(e) => setEdit({ ...edit, appName: e.target.value })}
              />
            </div>

            <div>
              <label className="text-xs text-white/[0.45] mb-1.5 block">إعلان الصفحة الرئيسية</label>
              <textarea
                className="field min-h-[80px]"
                value={edit.announcement ?? settings.announcement}
                onChange={(e) => setEdit({ ...edit, announcement: e.target.value })}
              />
            </div>

            <div className="rounded-2xl border border-amber-300/25 bg-amber-400/[0.07] p-3 space-y-3">
              <p className="text-xs font-bold text-amber-100 flex items-center gap-1.5">
                <WalletIcon size={13} /> بيانات استقبال الشحن (تظهر للمستخدم عند طلب الشحن)
              </p>
              <div>
                <label className="text-xs text-white/[0.45] mb-1.5 block">رقم المحفظة / الحساب</label>
                <input
                  className="field text-left"
                  dir="ltr"
                  placeholder="05xxxxxxxx"
                  value={edit.payWallet ?? settings.payWallet ?? ''}
                  onChange={(e) => setEdit({ ...edit, payWallet: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-white/[0.45] mb-1.5 block">اسم المستفيد</label>
                  <input
                    className="field"
                    placeholder="الاسم على المحفظة"
                    value={edit.payName ?? settings.payName ?? ''}
                    onChange={(e) => setEdit({ ...edit, payName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs text-white/[0.45] mb-1.5 block">نوع المحفظة</label>
                  <input
                    className="field"
                    placeholder="محفظة إلكترونية / بنك"
                    value={edit.payChannel ?? settings.payChannel ?? ''}
                    onChange={(e) => setEdit({ ...edit, payChannel: e.target.value })}
                  />
                </div>
              </div>
              <p className="text-[10px] text-white/35 leading-relaxed">
                عند طلب الشحن يرى المستخدم هذا الرقم مع زر نسخ، ويكتب الرقم الذي حوّل منه ويرفع صورة الإيصال.
              </p>
            </div>

            <div>
              <label className="text-xs text-white/[0.45] mb-1.5 block">ملاحظة الشحن</label>
              <textarea
                className="field min-h-[60px]"
                value={edit.topupNote ?? settings.topupNote}
                onChange={(e) => setEdit({ ...edit, topupNote: e.target.value })}
              />
            </div>

            <button
              onClick={() =>
                saveSettings({
                  appName: edit.appName ?? settings.appName,
                  announcement: edit.announcement ?? settings.announcement,
                  topupNote: edit.topupNote ?? settings.topupNote,
                  payWallet: edit.payWallet ?? settings.payWallet ?? '',
                  payName: edit.payName ?? settings.payName ?? '',
                  payChannel: edit.payChannel ?? settings.payChannel ?? '',
                })
              }
              disabled={busy === 'settings'}
              className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {busy === 'settings' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              حفظ الإعدادات
            </button>

            <div className="border-t border-white/[0.08] pt-4 space-y-2">
              <p className="text-xs text-white/[0.45] mb-1">صلاحيات التشغيل</p>

              <button
                onClick={() => saveSettings({ allowRoomCreation: !settings.allowRoomCreation })}
                className="w-full flex items-center justify-between rounded-2xl bg-white/5 px-3.5 py-3"
              >
                <span className="text-sm text-right">
                  السماح للمستخدمين بإنشاء غرف
                  <span className="block text-[10px] text-white/[0.35]">
                    حالياً: {settings.allowRoomCreation ? 'مسموح' : 'للوكلاء فقط'}
                  </span>
                </span>
                <span
                  className={`w-11 h-6 rounded-full relative transition ${
                    settings.allowRoomCreation ? 'bg-emerald-500/70' : 'bg-white/[0.15]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${
                      settings.allowRoomCreation ? 'right-0.5' : 'right-5.5'
                    }`}
                    style={{ right: settings.allowRoomCreation ? '2px' : '22px' }}
                  />
                </span>
              </button>

              <button
                onClick={() => saveSettings({ giftEnabled: !settings.giftEnabled })}
                className="w-full flex items-center justify-between rounded-2xl bg-white/5 px-3.5 py-3"
              >
                <span className="text-sm text-right">
                  تشغيل نظام الهدايا
                  <span className="block text-[10px] text-white/[0.35]">
                    حالياً: {settings.giftEnabled ? 'مفعّل' : 'موقوف'}
                  </span>
                </span>
                <span
                  className={`w-11 h-6 rounded-full relative transition ${
                    settings.giftEnabled ? 'bg-emerald-500/70' : 'bg-white/[0.15]'
                  }`}
                >
                  <span
                    className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all"
                    style={{ right: settings.giftEnabled ? '2px' : '22px' }}
                  />
                </span>
              </button>
            </div>

            <p className="text-[10px] text-white/25 leading-relaxed">
              هذه اللوحة لا تظهر لأي مستخدم أو وكيل — صلاحية الوصول مرتبطة بحساب مالك التطبيق فقط.
            </p>
          </div>
        )}
      </div>

      {form && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center"
          style={{ height: 'var(--visual-height, 100dvh)' }}
          onClick={() => setForm(null)}
        >
          <div
            className="w-full md:max-w-sm bg-[#100c22] border border-white/10 rounded-t-3xl md:rounded-3xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg mb-1">منح عملات</h3>
            <p className="text-xs text-white/40 mb-3">{form.name || 'مستخدم'}</p>
            <input
              className="field mb-3 text-center text-lg font-bold"
              inputMode="numeric"
              placeholder="عدد العملات"
              value={grantAmount}
              onChange={(e) => setGrantAmount(e.target.value.replace(/[^\d-]/g, ''))}
            />
            <div className="flex gap-2">
              <button
                onClick={grantCoins}
                disabled={busy === 'grant'}
                className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2"
              >
                {busy === 'grant' ? <Loader2 size={15} className="animate-spin" /> : <Coins size={15} />}
                منح
              </button>
              <button onClick={() => setForm(null)} className="btn-ghost px-4 py-2.5 text-sm">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
