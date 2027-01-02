import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ShieldCheck, Users, Activity, RefreshCw, Search, Ban, CheckCircle2, Crown, Lock,
  History, Home, Building2, Mic2, Wallet, Gift, Package, ClipboardList, MessageSquare,
  Database, Eye, Check, X, UserCog, Phone, UserPlus, Plus, Trash2, Power, Coins,
  Settings, FileText, Save, Edit3, Clock, Shield, ArrowUpCircle, ArrowDownCircle, Bot,
} from 'lucide-react'
import { auth } from '../lib/auth'
import { useAuthUser } from '../hooks/useApp'
import { localApiCall } from '../lib/local-store'
import { getAiControl, updateAiControl } from '../lib/sahra-ai'

const API_BASE = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')
const PREFIX = 'sahra_local_v1:'
const ACCOUNTS_KEY = PREFIX + 'accounts'
const AUDIT_KEY = PREFIX + 'audit'
const INPUT = 'w-full rounded-xl border border-white/10 bg-[#171222] px-3 py-3 text-sm text-white outline-none focus:border-violet-400/60'
const BTN = 'rounded-xl border border-white/10 bg-white/[.06] px-3 py-2 text-xs text-white/80 disabled:opacity-40'
const PRIMARY = 'rounded-xl bg-violet-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40'
const DANGER = 'rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200'
const SECTIONS = [
  { id: 'overview', label: 'الرئيسية', icon: Home },
  { id: 'users', label: 'المستخدمون وسجلاتهم', icon: Users },
  { id: 'phoneBans', label: 'حظر أرقام الهواتف', icon: Phone },
  { id: 'agencies', label: 'الوكالات', icon: Building2 },
  { id: 'agents', label: 'مندوبي الوكالات', icon: UserPlus },
  { id: 'hosts', label: 'المضيفون', icon: UserCog },
  { id: 'agencyHosts', label: 'مضيفو الوكالات', icon: Mic2 },
  { id: 'rooms', label: 'الغرف', icon: Mic2 },
  { id: 'sahraAI', label: 'إدارة روبوتات سهرة', icon: Bot },
  { id: 'wallet', label: 'المحافظ والعملات', icon: Wallet },
  { id: 'payouts', label: 'طلبات السحب النقدي', icon: Wallet },
  { id: 'userTopup', label: 'شحن المستخدمين', icon: ArrowUpCircle },
  { id: 'agencyTopup', label: 'شحن وكالات الشحن', icon: Building2 },
  { id: 'requests', label: 'طلبات الشحن والعضويات', icon: ClipboardList },
  { id: 'gifts', label: 'الهدايا', icon: Gift },
  { id: 'giftSplits', label: 'توزيع أرباح الهدايا', icon: Wallet },
  { id: 'packages', label: 'باقات العملات', icon: Coins },
  { id: 'vip', label: 'VIP والعضويات', icon: Package },
  { id: 'messages', label: 'الرسائل', icon: MessageSquare },
  { id: 'reports', label: 'التقارير', icon: Activity },
  { id: 'settings', label: 'إعدادات التطبيق', icon: Settings },
  { id: 'data', label: 'بيانات التطبيق', icon: Database },
  { id: 'audit', label: 'سجل الإجراءات', icon: History },
]
const COLLECTIONS = [
  'profiles','rooms','agencies','wallet','requests','messages','gifts','packages',
  '__tiers','__memberships','__pending_payments','settings','phone_bans','agency_wallet'
]
const read = key => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const readCollection = name => read(PREFIX + name)
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true }
  catch { return false }
}
const uid = prefix => (prefix || 'row_') + (globalThis.crypto?.randomUUID?.() || (Date.now() + '_' + Math.random().toString(36).slice(2)))
const titleOf = row => row?.displayName || row?.name || row?.title || row?.userName || row?.email || row?.phone || row?.id || 'بدون اسم'
const fmt = value => value == null || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)
const dateOf = value => value ? new Date(value).toLocaleString('ar-EG') : '—'
const normalizePhone = value => {
  let digits = String(value || '').replace(/[\s().-]/g, '')
  if (digits.startsWith('00')) digits = '+' + digits.slice(2)
  if (digits.startsWith('01') && digits.length === 11) digits = '+20' + digits.slice(1)
  else if (digits.startsWith('20') && !digits.startsWith('+')) digits = '+' + digits
  else if (/^\d{8,15}$/.test(digits) && !digits.startsWith('+')) digits = '+' + digits
  return digits
}
const isBanned = row => !!row && (row.permanentBan === true || (!!row.bannedUntil && Date.parse(row.bannedUntil) > Date.now()))
const isPhoneBanActive = row => !!row && (row.permanent === true || (!!row.bannedUntil && Date.parse(row.bannedUntil) > Date.now()))
const durationLabel = value => ({ '1':'ساعة واحدة','6':'6 ساعات','24':'يوم واحد','168':'7 أيام','720':'30 يومًا','permanent':'نهائي' }[value] || value)

function Stat({ label, value, icon: Icon }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><Icon size={18} className="mb-3 text-violet-300"/><div className="text-2xl font-bold">{Number(value || 0).toLocaleString('ar-EG')}</div><div className="mt-1 text-xs text-white/45">{label}</div></div>
}
function Empty({ text }) { return <p className="py-8 text-center text-sm text-white/40">{text || 'لا توجد سجلات في هذا القسم على هذا الجهاز.'}</p> }
function SearchBox({ value, onChange, placeholder }) {
  return <div className="flex items-center gap-2 rounded-xl bg-white/[.06] px-3"><Search size={17} className="text-white/40"/><input className="w-full bg-transparent py-3 text-sm outline-none" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || 'بحث...'}/></div>
}
function Field({ label, value, onChange, placeholder, type }) {
  return <label className="block space-y-1.5"><span className="text-xs text-white/55">{label}</span><input className={INPUT} type={type || 'text'} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder || ''}/></label>
}
function SelectField({ label, value, onChange, children }) {
  return <label className="block space-y-1.5"><span className="text-xs text-white/55">{label}</span><select className={INPUT} value={value} onChange={e => onChange(e.target.value)}>{children}</select></label>
}

export default function OwnerPanel() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const isOwner = !!user && auth.isAppOwner()
  const [tab, setTab] = useState('overview')
  const [data, setData] = useState({})
  const [collections, setCollections] = useState([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [revision, setRevision] = useState(0)
  const [aiControl, setAiControl] = useState(() => getAiControl())
  const [selectedUserId, setSelectedUserId] = useState('')
  const [banDuration, setBanDuration] = useState('24')
  const [phone, setPhone] = useState('')
  const [phoneBanDuration, setPhoneBanDuration] = useState('permanent')
  const [reason, setReason] = useState('')
  const [agencyForm, setAgencyForm] = useState({ name: '', ownerId: '', about: '', city: '', contactPhone: '' })
  const [agentUserId, setAgentUserId] = useState('')
  const [agentAgencyId, setAgentAgencyId] = useState('')
  const [hostUserId, setHostUserId] = useState('')
  const [walletUserId, setWalletUserId] = useState('')
  const [walletAmount, setWalletAmount] = useState('')
  const [walletReason, setWalletReason] = useState('')
  const [walletMode, setWalletMode] = useState('grant')
  const [agencyWalletId, setAgencyWalletId] = useState('')
  const [agencyWalletAmount, setAgencyWalletAmount] = useState('')
  const [agencyWalletReason, setAgencyWalletReason] = useState('')
  const [agencyWalletMode, setAgencyWalletMode] = useState('grant')
  const [giftForm, setGiftForm] = useState({ name: '', emoji: '🎁', price: '' })
  const [packageForm, setPackageForm] = useState({ name: '', coins: '', price: '' })
  const [tierForm, setTierForm] = useState({ id: '', name: '', price: '', period: 'month', currency: 'EGP' })
  const [settingsForm, setSettingsForm] = useState({ appName: 'سهرة', announcement: '', payChannel: '', payName: '', payWallet: '', topupNote: '', minTopup: '50' })
  const [payoutItems, setPayoutItems] = useState([])
  const [payoutLoading, setPayoutLoading] = useState(false)
  const [payoutAuditItems, setPayoutAuditItems] = useState([])
  const [payoutAuditLoading, setPayoutAuditLoading] = useState(false)
  const [giftSplitLoading, setGiftSplitLoading] = useState(false)
  const [giftSplitSaving, setGiftSplitSaving] = useState(false)
  const [giftSplitData, setGiftSplitData] = useState(null)
  const [giftSplitForm, setGiftSplitForm] = useState({ host: '', agency: '', platform: '', effectiveAt: '' })

  const refresh = useCallback(() => {
    const next = {}
    COLLECTIONS.forEach(name => { next[name] = readCollection(name) })
    next.accounts = read(ACCOUNTS_KEY)
    next.audit = read(AUDIT_KEY).slice().reverse()
    setData(next)
    let keys = []
    try { keys = Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)).sort() } catch {}
    setCollections(keys.map(name => ({ name, count: readCollection(name).length })))
    setRevision(v => v + 1)
  }, [])
  useEffect(() => { if (isOwner) refresh() }, [isOwner, refresh])
  useEffect(() => {
    if (!isOwner) return
    const listener = () => refresh()
    window.addEventListener('storage', listener)
    return () => window.removeEventListener('storage', listener)
  }, [isOwner, refresh])
  useEffect(() => {
    const saved = (data.settings || [])[0]
    if (saved) setSettingsForm({
      appName: saved.appName || 'سهرة',
      announcement: saved.announcement || '',
      payChannel: saved.payChannel || '',
      payName: saved.payName || '',
      payWallet: saved.payWallet || '',
      topupNote: saved.topupNote || '',
      minTopup: String(saved.minTopup ?? 50),
    })
  }, [data.settings?.[0]?.id])

  const accounts = data.accounts || []
  const profiles = data.profiles || []
  const agencies = data.agencies || []
  const walletRows = data.wallet || []
  const agencyWalletRows = data.agency_wallet || []
  const requests = data.requests || []
  const pendingMemberships = data.__pending_payments || []
  const gifts = data.gifts || []
  const packages = data.packages || []
  const tiers = data.__tiers || []
  const memberships = data.__memberships || []
  const rooms = data.rooms || []
  const phoneBans = data.phone_bans || []
  const profileFor = id => profiles.find(p => p.userId === id || p.id === 'u_' + id)
  const accountFor = id => accounts.find(a => a.id === id)
  const balanceFor = id => walletRows.filter(r => r.userId === id).reduce((n, r) => n + (Number(r.amount) || 0), 0)
  const nameFor = id => {
    const a = accountFor(id), p = profileFor(id)
    return p?.name || a?.displayName || id || 'غير معروف'
  }
  const filteredAccounts = accounts.filter(a => [a.displayName, a.email, a.phone, a.id].join(' ').toLowerCase().includes(query.toLowerCase()))
  const selectedUser = accounts.find(a => a.id === selectedUserId)
  const selectedProfile = selectedUser ? profileFor(selectedUser.id) : null
  const userHistory = selectedUser ? [
    ...walletRows.filter(r => r.userId === selectedUser.id).map(r => ({ ...r, collection: 'wallet' })),
    ...requests.filter(r => r.userId === selectedUser.id).map(r => ({ ...r, collection: 'requests' })),
    ...pendingMemberships.filter(r => r.userId === selectedUser.id).map(r => ({ ...r, collection: '__pending_payments' })),
    ...memberships.filter(r => r.userId === selectedUser.id).map(r => ({ ...r, collection: '__memberships' })),
    ...rooms.filter(r => r.hostId === selectedUser.id).map(r => ({ ...r, collection: 'rooms' })),
    ...(data.messages || []).filter(r => r.userId === selectedUser.id).map(r => ({ ...r, collection: 'messages' })),
  ].sort((a, b) => String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || ''))) : []
  const agents = profiles.filter(p => p.role === 'agent' || p.agencyId)
  const hosts = profiles.filter(p => p.isHost === true || p.role === 'host')
  const agencyHosts = hosts
  const pendingCount = requests.filter(r => r.status === 'pending').length + pendingMemberships.filter(r => r.status === 'pending').length
  const giftCount = walletRows.filter(r => String(r.kind || '').includes('gift')).length
  const walletNet = walletRows.reduce((n, r) => n + (Number(r.amount) || 0), 0)
  const agencyBalanceFor = id => agencyWalletRows.filter(r => r.agencyId === id).reduce((n, r) => n + (Number(r.amount) || 0), 0)

  function log(action, target, why) {
    const rows = read(AUDIT_KEY)
    rows.push({
      id: uid('audit_'), actorId: user?.id, actorName: user?.displayName || 'المالك',
      action, targetId: target?.id || target?.userId || '', targetName: titleOf(target || {}),
      reason: why || '', createdAt: new Date().toISOString(),
    })
    return write(AUDIT_KEY, rows.slice(-1000))
  }
  function message(text) { setNotice(text); window.setTimeout(() => setNotice(''), 4500) }
  function changeAiControl(patch) {
    try {
      const next = updateAiControl(patch)
      setAiControl(next)
      message('تم حفظ إعدادات روبوتات سهرة على هذا الجهاز.')
      log('تعديل إعدادات SAHRA AI', { id: 'sahra-ai' }, 'من لوحة المالك')
    } catch (error) {
      message(error?.message || 'تعذر حفظ إعدادات الروبوتات.')
    }
  }
  function askReason(defaultText) {
    const value = window.prompt('اكتب سبب الإجراء (3 أحرف على الأقل)', defaultText || '')
    return value && value.trim().length >= 3 ? value.trim() : ''
  }
  async function saveRow(collection, row, id) {
    const rowId = id || row.id || uid(collection + '_')
    const existing = readCollection(collection).some(item => item.id === rowId)
    const method = existing ? 'updateShared' : 'insertShared'
    const saved = await localApiCall(method, { collection, id: rowId, data: { ...row, id: rowId } })
    refresh()
    return saved
  }
  async function removeRow(collection, id) {
    await localApiCall('deleteShared', { collection, id })
    refresh()
  }
  function saveAccounts(rows) {
    if (!write(ACCOUNTS_KEY, rows)) { message('مساحة التخزين ممتلئة. لم يتم حفظ التغيير. احذف بعض البيانات ثم حاول مرة أخرى.'); return false }
    refresh(); return true
  }

  async function banAccount(account) {
    if (!account || account.role === 'owner') return
    const why = askReason('مخالفة قواعد التطبيق')
    if (!why) return
    const until = banDuration === 'permanent' ? null : new Date(Date.now() + Number(banDuration) * 3600000).toISOString()
    const rows = read(ACCOUNTS_KEY)
    const next = rows.map(a => a.id === account.id ? { ...a, permanentBan: banDuration === 'permanent', bannedUntil: until, banReason: why, bannedAt: new Date().toISOString() } : a)
    if (!saveAccounts(next)) return
    const audited = log('حظر مستخدم ' + durationLabel(banDuration), account, why)
    message(audited ? 'تم حفظ الحظر محليًا وسيُمنع الحساب عند محاولة تسجيل الدخول على هذا الجهاز.' : 'تم حفظ الحظر، لكن تعذر حفظ سجل الإجراء بسبب امتلاء مساحة التخزين.')
  }
  function unbanAccount(account) {
    if (!account || account.role === 'owner') return
    const why = askReason('رفع الحظر')
    if (!why) return
    const rows = read(ACCOUNTS_KEY).map(a => {
      if (a.id !== account.id) return a
      const copy = { ...a }; delete copy.permanentBan; delete copy.bannedUntil; delete copy.banReason; delete copy.bannedAt
      return copy
    })
    if (!saveAccounts(rows)) return
    const audited = log('رفع حظر مستخدم', account, why)
    message(audited ? 'تم رفع الحظر المحلي.' : 'تم رفع الحظر، لكن تعذر حفظ سجل الإجراء بسبب امتلاء مساحة التخزين.')
  }
  function toggleAccount(account) {
    if (!account || account.role === 'owner') return
    const why = askReason(account.active === false ? 'إعادة تفعيل الحساب' : 'إيقاف الحساب')
    if (!why) return
    saveAccounts(accounts.map(a => a.id === account.id ? { ...a, active: a.active === false, updatedAt: new Date().toISOString() } : a))
    log(account.active === false ? 'تفعيل حساب' : 'إيقاف حساب', account, why)
    message('تم تحديث حالة الحساب.')
  }
  function banPhone(value, duration, why, target) {
    const normalizedPhone = normalizePhone(value)
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) { message('اكتب رقم هاتف صحيحًا مع مفتاح الدولة.'); return }
    const until = duration === 'permanent' ? null : new Date(Date.now() + Number(duration) * 3600000).toISOString()
    const old = readCollection('phone_bans')
    const row = { id: 'phone_' + normalizedPhone.replace(/\D/g, ''), phone: normalizedPhone, normalizedPhone, permanent: duration === 'permanent', bannedUntil: until, reason: why, createdAt: new Date().toISOString(), targetUserId: target?.id || '' }
    const exists = old.some(x => x.normalizedPhone === normalizedPhone)
    const saved = exists ? old.map(x => x.normalizedPhone === normalizedPhone ? { ...x, ...row } : x) : [...old, row]
    if (!write(PREFIX + 'phone_bans', saved)) { message('مساحة التخزين ممتلئة. لم يتم تسجيل حظر الرقم.'); return }
    const audited = log('حظر رقم هاتف ' + durationLabel(duration), row, why)
    refresh(); message(audited ? 'تم تسجيل حظر الرقم على هذا الجهاز.' : 'تم تسجيل الحظر، لكن تعذر حفظ سجل الإجراء بسبب امتلاء مساحة التخزين.')
  }
  function unbanPhone(row) {
    const why = askReason('رفع حظر رقم الهاتف')
    if (!why) return
    if (!write(PREFIX + 'phone_bans', phoneBans.filter(x => x.id !== row.id))) { message('مساحة التخزين ممتلئة. لم يتم رفع الحظر.'); return }
    const audited = log('رفع حظر رقم هاتف', row, why)
    refresh(); message(audited ? 'تم رفع حظر الرقم.' : 'تم رفع الحظر، لكن تعذر حفظ سجل الإجراء بسبب امتلاء مساحة التخزين.')
  }
  async function assignProfile(account, patch, action) {
    if (!account) return
    const old = profileFor(account.id)
    const row = { ...(old || {}), userId: account.id, name: old?.name || account.displayName || 'مستخدم', email: account.email || old?.email || '', phone: account.phone || old?.phone || '', ...patch }
    const id = old?.id || 'u_' + account.id
    await saveRow('profiles', row, id)
    log(action, account, askReason('إدارة صلاحيات الحساب') || 'تعديل من لوحة المالك')
    message('تم حفظ بيانات الحساب.')
  }
  async function createAgency() {
    if (!agencyForm.name.trim() || !agencyForm.ownerId) { message('اكتب اسم الوكالة وأدخل ID مالكها.'); return }
    const owner = accountFor(agencyForm.ownerId.trim())
    if (!owner) { message('لم يتم العثور على مستخدم بهذا الـ ID.'); return }
    const row = {
      id: uid('agency_'), ownerId: owner.id, ownerName: nameFor(owner.id),
      name: agencyForm.name.trim(), about: agencyForm.about.trim(), city: agencyForm.city.trim(),
      contactPhone: agencyForm.contactPhone.trim() || owner.phone || '',
      code: 'SH' + Math.random().toString(36).slice(2, 7).toUpperCase(),
      status: 'active', createdAt: new Date().toISOString(), createdBy: user?.id,
    }
    await saveRow('agencies', row, row.id)
    setAgencyForm({ name: '', ownerId: '', about: '', city: '', contactPhone: '' })
    log('إنشاء وكالة', row, 'إنشاء من لوحة المالك'); message('تم إنشاء الوكالة.')
  }
  async function updateAgency(agency, patch, action) {
    const why = askReason(action)
    if (!why) return
    await saveRow('agencies', { ...agency, ...patch, updatedAt: new Date().toISOString() }, agency.id)
    log(action, agency, why); message('تم تحديث الوكالة.')
  }
  async function deleteAgency(agency) {
    if (!window.confirm('حذف وكالة ' + agency.name + ' نهائيًا؟ سيتم فك ربط أفرادها فقط.')) return
    const members = profiles.filter(p => p.agencyId === agency.id)
    for (const p of members) await localApiCall('updateShared', { collection: 'profiles', id: p.id, data: { agencyId: '', agencyName: '', role: p.isHost ? 'user' : 'user' } })
    await removeRow('agencies', agency.id)
    log('حذف وكالة', agency, 'حذف نهائي من لوحة المالك'); message('تم حذف الوكالة وفك ربط أفرادها.')
  }
  async function addAgent() {
    const account = accountFor(agentUserId), agency = agencies.find(a => a.id === agentAgencyId)
    if (!account || !agency) { message('حدد المستخدم والوكالة.'); return }
    await assignProfile(account, { role: 'agent', agencyId: agency.id, agencyName: agency.name, agentActive: true }, 'إضافة مندوب وكالة')
    setAgentUserId('')
  }
  async function removeAgent(profile) {
    const account = accountFor(profile.userId)
    const why = askReason('إزالة مندوب من الوكالة')
    if (!why) return
    await saveRow('profiles', { ...profile, role: 'user', agencyId: '', agencyName: '', agentActive: false }, profile.id)
    log('إزالة مندوب وكالة', account || profile, why); message('تم فك ربط المندوب.')
  }
  async function addHost() {
    const account = accountFor(hostUserId)
    if (!account) { message('حدد حساب المضيف.'); return }
    await assignProfile(account, { isHost: true, hostEnabled: true }, 'إضافة مضيف')
    setHostUserId('')
  }
  async function toggleHost(profile) {
    const why = askReason(profile.isHost ? 'إلغاء صفة المضيف' : 'تفعيل صفة المضيف')
    if (!why) return
    await saveRow('profiles', { ...profile, isHost: !profile.isHost, hostEnabled: !profile.isHost }, profile.id)
    log(profile.isHost ? 'إلغاء صفة مضيف' : 'تعيين مضيف', profile, why); message('تم تحديث صفة المضيف.')
  }
  async function linkHostToAgency(profile, agencyId) {
    const agency = agencies.find(a => a.id === agencyId)
    if (agencyId && !agency) { message('لم يتم العثور على وكالة بهذا الـ ID.'); return }
    const why = askReason(agency ? 'ربط المضيف بوكالة ' + agency.name : 'فك ربط المضيف من الوكالة')
    if (!why) return
    await saveRow('profiles', { ...profile, agencyId: agency ? agency.id : '', agencyName: agency ? agency.name : '' }, profile.id)
    log(agency ? 'ربط مضيف بوكالة' : 'فك ربط مضيف من وكالة', profile, why)
    message('تم تحديث ربط المضيف بالوكالة.')
  }
  async function assignRoomHost(room, hostId) {
    const host = accountFor(hostId)
    const profile = host && profileFor(host.id)
    const why = askReason('تعيين مضيف للغرفة')
    if (!why) return
    await saveRow('rooms', { ...room, hostId: hostId || '', hostName: host ? (profile?.name || host.displayName) : '' }, room.id)
    log('تغيير مضيف غرفة', room, why); message('تم تحديث مضيف الغرفة.')
  }
  async function adjustWallet() {
    const account = accountFor(walletUserId)
    const amount = Math.abs(Number(walletAmount))
    if (!account || !Number.isFinite(amount) || amount <= 0 || !walletReason.trim()) { message('حدد المستخدم والكمية واكتب السبب.'); return }
    const balance = balanceFor(account.id)
    if (walletMode === 'deduct' && amount > balance) { message('الرصيد الحالي لا يكفي للخصم.'); return }
    const signed = walletMode === 'deduct' ? -amount : amount
    const row = { id: uid('wallet_'), userId: account.id, amount: signed, kind: walletMode === 'deduct' ? 'admin_deduction' : 'grant', note: walletReason.trim(), actorId: user?.id, actorName: user?.displayName || 'المالك', createdAt: new Date().toISOString() }
    await saveRow('wallet', row, row.id)
    log(walletMode === 'deduct' ? 'خصم عملات' : 'إضافة عملات', account, walletReason)
    setWalletAmount(''); setWalletReason(''); refresh(); message('تم تسجيل حركة المحفظة وتحديث الرصيد المحلي.')
  }
  async function rechargeUser() {
    const account = accountFor(walletUserId)
    const amount = Math.abs(Number(walletAmount))
    if (!account || !Number.isFinite(amount) || amount <= 0 || !walletReason.trim()) {
      message('اختر المستخدم واكتب كمية صحيحة وسبب الشحن.'); return
    }
    const row = {
      id: uid('wallet_topup_'), userId: account.id, amount,
      kind: 'admin_topup', note: walletReason.trim(),
      actorId: user?.id, actorName: user?.displayName || 'المالك',
      createdAt: new Date().toISOString(),
    }
    await saveRow('wallet', row, row.id)
    log('شحن رصيد مستخدم', account, walletReason.trim())
    setWalletAmount(''); setWalletReason(''); refresh()
    message('تم شحن المستخدم وتسجيل الحركة في محفظته.')
  }
  async function adjustAgencyWallet() {
    const agency = agencies.find(a => a.id === agencyWalletId)
    const amount = Math.abs(Number(agencyWalletAmount))
    if (!agency || !Number.isFinite(amount) || amount <= 0 || !agencyWalletReason.trim()) {
      message('اختر الوكالة واكتب كمية صحيحة وسبب العملية.'); return
    }
    const balance = agencyBalanceFor(agency.id)
    if (agencyWalletMode === 'deduct' && amount > balance) {
      message('رصيد الوكالة الحالي لا يكفي للخصم.'); return
    }
    const signedAmount = agencyWalletMode === 'deduct' ? -amount : amount
    const row = {
      id: uid('agency_wallet_'), agencyId: agency.id, agencyName: agency.name,
      amount: signedAmount,
      kind: agencyWalletMode === 'deduct' ? 'admin_deduction' : 'admin_topup',
      note: agencyWalletReason.trim(), actorId: user?.id,
      actorName: user?.displayName || 'المالك', createdAt: new Date().toISOString(),
    }
    await saveRow('agency_wallet', row, row.id)
    log(agencyWalletMode === 'deduct' ? 'خصم من رصيد وكالة' : 'شحن رصيد وكالة', agency, agencyWalletReason.trim())
    setAgencyWalletAmount(''); setAgencyWalletReason(''); refresh()
    message(agencyWalletMode === 'deduct' ? 'تم خصم رصيد الوكالة وتسجيل الحركة.' : 'تم شحن رصيد الوكالة وتسجيل الحركة.')
  }
  async function decideRequest(row, status) {
    if (row.status !== 'pending') return
    const why = askReason(status === 'approved' ? 'اعتماد الطلب' : 'رفض الطلب')
    if (!why) return
    if (status === 'approved' && row.type === 'topup') {
      const entryId = row.walletEntryId || ('topup_' + row.id)
      const exists = walletRows.some(w => w.id === entryId)
      if (!exists) {
        await saveRow('wallet', {
          id: entryId, userId: row.userId, amount: Number(row.coins) || 0,
          kind: 'topup', note: 'اعتماد طلب شحن ' + (row.packageName || ''),
          requestId: row.id, actorId: user?.id, createdAt: new Date().toISOString(),
        }, entryId)
      }
      await saveRow('requests', { ...row, status, walletEntryId: entryId, decidedAt: new Date().toISOString(), decidedBy: user?.id, decisionReason: why }, row.id)
    } else {
      await saveRow(row.collectionName || 'requests', { ...row, status, decidedAt: new Date().toISOString(), decidedBy: user?.id, decisionReason: why }, row.id)
      if (status === 'approved' && row.type === 'agent') {
        const account = accountFor(row.userId)
        if (account) await assignProfile(account, { role: 'agent', agentActive: true }, 'اعتماد طلب مندوب')
      }
    }
    log(status === 'approved' ? 'اعتماد طلب' : 'رفض طلب', row, why)
    refresh(); message(status === 'approved' ? 'تم اعتماد الطلب.' : 'تم رفض الطلب.')
  }
  async function decideMembership(row, status) {
    if (row.status !== 'pending') return
    const why = askReason(status === 'approved' ? 'اعتماد العضوية' : 'رفض العضوية')
    if (!why) return
    const now = new Date()
    await saveRow('__pending_payments', { ...row, status, decidedAt: now.toISOString(), decidedBy: user?.id, reason: why }, row.id)
    if (status === 'approved') {
      const tier = tiers.find(t => t.id === row.tierId)
      const periodHours = ({ day: 24, week: 168, month: 720, quarter: 2160, half_year: 4368, year: 8760 })[tier?.period || 'month']
      const expiresAt = tier?.period === 'lifetime' ? null : new Date(now.getTime() + (periodHours || 720) * 3600000).toISOString()
      const memId = 'mem_' + row.userId
      await saveRow('__memberships', { id: memId, userId: row.userId, tierId: row.tierId, status: 'active', startedAt: now.toISOString(), expiresAt, quotas: { ...(tier?.quotas || {}) } }, memId)
    }
    log(status === 'approved' ? 'اعتماد عضوية' : 'رفض عضوية', row, why); refresh(); message('تم تحديث طلب العضوية.')
  }
  async function addGift() {
    if (!giftForm.name.trim() || Number(giftForm.price) <= 0) { message('أدخل اسم الهدية وسعرًا صحيحًا.'); return }
    const row = { id: uid('gift_'), name: giftForm.name.trim(), emoji: giftForm.emoji || '🎁', price: Number(giftForm.price), active: true, createdAt: new Date().toISOString() }
    await saveRow('gifts', row, row.id); setGiftForm({ name: '', emoji: '🎁', price: '' }); log('إضافة هدية', row, 'إضافة من لوحة المالك'); message('تمت إضافة الهدية.')
  }
  async function addPackage() {
    if (!packageForm.name.trim() || Number(packageForm.coins) <= 0 || Number(packageForm.price) < 0) { message('أدخل اسم الباقة وعدد العملات والسعر.'); return }
    const row = { id: uid('package_'), name: packageForm.name.trim(), coins: Number(packageForm.coins), price: Number(packageForm.price), active: true, sortOrder: packages.length + 1, createdAt: new Date().toISOString() }
    await saveRow('packages', row, row.id); setPackageForm({ name: '', coins: '', price: '' }); log('إضافة باقة عملات', row, 'إضافة من لوحة المالك'); message('تمت إضافة الباقة.')
  }
  async function addTier() {
    if (!tierForm.id.trim() || !tierForm.name.trim() || Number(tierForm.price) < 0) { message('أدخل معرف VIP والاسم والسعر.'); return }
    const id = tierForm.id.trim().replace(/\s+/g, '_')
    const row = { id, name: tierForm.name.trim(), price: Number(tierForm.price), currency: tierForm.currency || 'EGP', period: tierForm.period, quotas: {}, perks: [] }
    await saveRow('__tiers', row, id); setTierForm({ id: '', name: '', price: '', period: 'month', currency: 'EGP' }); log('إضافة مستوى VIP', row, 'إضافة من لوحة المالك'); message('تمت إضافة مستوى VIP.')
  }
  async function saveSettings() {
    const old = (data.settings || [])[0] || { id: 'main' }
    const row = { ...old, ...settingsForm, minTopup: Number(settingsForm.minTopup) || 0, id: old.id || 'main', updatedAt: new Date().toISOString() }
    await saveRow('settings', row, row.id)
    log('تعديل إعدادات التطبيق', row, 'حفظ إعدادات لوحة المالك')
    message('تم حفظ الإعدادات المحلية.')
  }
  async function editAgencyName(agency) {
    const name = window.prompt('اسم الوكالة', agency.name || '')
    if (!name || !name.trim()) return
    await updateAgency(agency, { name: name.trim() }, 'تعديل اسم وكالة')
  }
  async function editTier(tier) {
    const price = window.prompt('سعر العضوية', String(tier.price ?? 0))
    if (price == null || !Number.isFinite(Number(price)) || Number(price) < 0) return
    await saveRow('__tiers', { ...tier, price: Number(price) }, tier.id)
    log('تعديل سعر VIP', tier, 'تعديل من لوحة المالك'); message('تم تحديث سعر العضوية.')
  }

  async function loadGiftSplits() {
    if (!API_BASE) { message('عنوان السيرفر غير مضبوط في VITE_API_BASE.'); return }
    setGiftSplitData(null)
    setGiftSplitLoading(true)
    try {
      const response = await fetch(API_BASE + '/api/admin/gift-splits', { headers: { Authorization: 'Bearer ' + auth.getToken() } })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر تحميل إعدادات توزيع الهدايا')
      setGiftSplitData(payload)
    } catch (error) { message(error.message || 'تعذر تحميل إعدادات توزيع الهدايا.') }
    finally { setGiftSplitLoading(false) }
  }
  async function saveGiftSplit() {
    const host = Number(giftSplitForm.host), agency = Number(giftSplitForm.agency), platform = Number(giftSplitForm.platform)
    if (![host, agency, platform].every(value => Number.isFinite(value) && value >= 0 && value <= 100)) { message('أدخل نسبًا صحيحة بين 0 و100.'); return }
    if (Math.round(host * 100) + Math.round(agency * 100) + Math.round(platform * 100) !== 10000) { message('يجب أن يكون مجموع نسب المضيف والوكالة والمنصة 100%.'); return }
    if (!giftSplitForm.effectiveAt || !Number.isFinite(Date.parse(giftSplitForm.effectiveAt))) { message('حدد تاريخ ووقت سريان النسب.'); return }
    setGiftSplitSaving(true)
    try {
      const response = await fetch(API_BASE + '/api/admin/gift-splits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.getToken() },
        body: JSON.stringify({ hostBps: Math.round(host * 100), agencyBps: Math.round(agency * 100), platformBps: Math.round(platform * 100), effectiveAt: new Date(giftSplitForm.effectiveAt).toISOString() }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر حفظ نسب التوزيع')
      setGiftSplitForm({ host: '', agency: '', platform: '', effectiveAt: '' })
      message('تم حفظ إصدار جديد لنسب توزيع الهدايا على السيرفر.')
      await loadGiftSplits()
    } catch (error) { message(error.message || 'تعذر حفظ نسب التوزيع.') }
    finally { setGiftSplitSaving(false) }
  }

  async function loadPayouts() {
    if (!API_BASE) { message('عنوان السيرفر غير مضبوط في VITE_API_BASE.'); return }
    setPayoutLoading(true)
    try {
      const response = await fetch(API_BASE + '/api/admin/payouts/withdrawals', { headers: { Authorization: 'Bearer ' + auth.getToken() } })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر تحميل طلبات السحب')
      setPayoutItems(Array.isArray(payload.items) ? payload.items : [])
    } catch (error) { message(error.message || 'تعذر تحميل طلبات السحب.') }
    finally { setPayoutLoading(false) }
  }
  async function loadPayoutAudit() {
    if (!API_BASE) return
    setPayoutAuditLoading(true)
    try {
      const response = await fetch(API_BASE + '/api/admin/payouts/audit', { headers: { Authorization: 'Bearer ' + auth.getToken() } })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر تحميل سجل تدقيق السحب')
      setPayoutAuditItems(Array.isArray(payload.items) ? payload.items : [])
    } catch (error) { message(error.message || 'تعذر تحميل سجل تدقيق السحب.') }
    finally { setPayoutAuditLoading(false) }
  }
  async function reviewPayout(item, decision) {
    const note = window.prompt(decision === 'approve' ? 'ملاحظة اعتماد الطلب (اختياري)' : 'سبب رفض الطلب (اختياري)', '')
    if (note === null) return
    setBusy('payout-' + item._id)
    try {
      const response = await fetch(API_BASE + '/api/admin/payouts/withdrawals/' + encodeURIComponent(item._id) + '/review', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.getToken() }, body: JSON.stringify({ decision, note }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر مراجعة الطلب')
      message(decision === 'approve' ? 'تم اعتماد طلب السحب.' : 'تم رفض الطلب وإرجاع المبلغ إلى رصيد المستحقات.')
      await loadPayouts()
    } catch (error) { message(error.message || 'تعذر تنفيذ المراجعة.') }
    finally { setBusy('') }
  }
  async function markPayoutPaid(item) {
    const paymentReference = window.prompt('أدخل مرجع التحويل أو رقم العملية بعد تنفيذ الدفع')
    if (!paymentReference || paymentReference.trim().length < 3) return
    setBusy('payout-' + item._id)
    try {
      const response = await fetch(API_BASE + '/api/admin/payouts/withdrawals/' + encodeURIComponent(item._id) + '/mark-paid', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.getToken() }, body: JSON.stringify({ paymentReference: paymentReference.trim() }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'تعذر تسجيل الدفع')
      message('تم تسجيل الطلب كمدفوع.')
      await loadPayouts()
    } catch (error) { message(error.message || 'تعذر تسجيل الدفع.') }
    finally { setBusy('') }
  }
  useEffect(() => { if (isOwner && tab === 'payouts') { loadPayouts(); loadPayoutAudit() } }, [isOwner, tab])
  useEffect(() => { if (isOwner && tab === 'giftSplits') loadGiftSplits() }, [isOwner, tab])

  if (!isOwner) return <div className="flex-1 grid place-items-center p-6"><div className="max-w-sm text-center"><Lock size={32} className="mx-auto mb-4 text-rose-300"/><h2 className="mb-2 text-xl font-bold">هذه الصفحة للمالك فقط</h2><p className="mb-5 text-sm text-white/45">صلاحية المالك محفوظة محليًا على هذا الجهاز.</p><button onClick={() => navigate('/')} className={PRIMARY}>العودة</button></div></div>

  const currentTab = SECTIONS.find(s => s.id === tab)
  const phoneBansFiltered = phoneBans.filter(b => [b.phone, b.reason].join(' ').toLowerCase().includes(query.toLowerCase()))
  const agentAccounts = agents.map(p => ({ ...p, account: accountFor(p.userId) })).filter(p => p.account)
  const hostAccounts = hosts.map(p => ({ ...p, account: accountFor(p.userId) })).filter(p => p.account)
  const allRequests = [
    ...requests.map(r => ({ ...r, collectionName: 'requests' })),
    ...pendingMemberships.map(r => ({ ...r, collectionName: '__pending_payments' })),
  ].filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase()))

  return <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-28 pt-5"><div className="mx-auto max-w-6xl">
    <header className="mb-5 flex items-center justify-between gap-3"><div><div className="flex items-center gap-2 text-amber-200"><Crown size={20}/><span className="text-xs font-bold">إدارة سهرة المحلية</span></div><h1 className="mt-2 text-2xl font-bold">لوحة تحكم المالك</h1><p className="mt-1 text-xs text-white/40">صلاحيات وإدارة محلية على هذا الجهاز</p></div><button onClick={refresh} disabled={!!busy} className={BTN} aria-label="تحديث"><RefreshCw size={18}/></button></header>
    <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{SECTIONS.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setTab(id); setQuery('') }} className={'flex items-center gap-2 rounded-xl px-3 py-3 text-right text-xs ' + (tab === id ? 'bg-violet-600 text-white' : 'bg-white/5 text-white/60')}><Icon size={16}/><span>{label}</span></button>)}</nav>
    {notice && <div className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</div>}
    {tab !== 'overview' && tab !== 'settings' && tab !== 'data' && tab !== 'audit' && tab !== 'sahraAI' && <div className="mb-3"><SearchBox value={query} onChange={setQuery}/></div>}

    {tab === 'overview' && <section><div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="إجمالي الحسابات" value={accounts.length} icon={Users}/><Stat label="الحسابات النشطة" value={accounts.filter(a => a.active !== false && !isBanned(a)).length} icon={Activity}/><Stat label="الحسابات المحظورة" value={accounts.filter(isBanned).length} icon={Ban}/><Stat label="الغرف" value={rooms.length} icon={Mic2}/>
      <Stat label="الوكالات" value={agencies.length} icon={Building2}/><Stat label="المندوبون" value={agents.length} icon={UserPlus}/><Stat label="المضيفون" value={hosts.length} icon={UserCog}/><Stat label="الطلبات المعلقة" value={pendingCount} icon={ClipboardList}/>
      <Stat label="حركات المحفظة" value={walletRows.length} icon={Wallet}/><Stat label="عمليات الهدايا" value={giftCount} icon={Gift}/><Stat label="طلبات الشحن" value={requests.filter(r => r.type === 'topup').length} icon={Coins}/><Stat label="إجمالي صافي العملات المسجلة" value={walletNet} icon={Activity}/>
    </div><div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-7 text-amber-100/80">تنبيه مهم: هذه النسخة محلية. الحسابات والسجلات والحظر تظهر على هذا الجهاز فقط، ولا يمكنها حظر مستخدم على جهاز آخر أو إظهار مستخدمي بقية الأجهزة. كذلك اعتماد الشحن هنا يضيف عملات افتراضية محليًا ولا ينفذ تحويلًا ماليًا حقيقيًا.</div></section>}


    {tab === 'sahraAI' && <section className="space-y-4">
      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/[.06] p-4">
        <div className="flex items-center gap-2"><Bot className="text-violet-200"/><h3 className="font-bold">SAHRA AI – روبوتات سهرة الذكية</h3></div>
        <p className="mt-2 text-sm leading-7 text-white/60">طبقة تحكم أولية محلية. الروبوتات تبدأ متوقفة افتراضيًا، ولا يوجد اتصال حاليًا بمزوّد ذكاء اصطناعي أو خادم صوتي.</p>
        <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/[.06] p-3 text-xs leading-6 text-amber-100/80">تنبيه أمان: هذه الإعدادات محفوظة على هذا الجهاز فقط، وليست مفتاح إيقاف مركزيًا على الخادم. لا تُفعّل النظام للمستخدمين قبل إنشاء الخادم وعزل الصلاحيات واختبار الحماية.</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
          <p className="text-xs text-white/45">الحالة العامة</p>
          <p className="mt-2 text-lg font-bold">{aiControl.enabled && !aiControl.emergencyStop ? 'مفعّل محليًا' : 'متوقف'}</p>
          <button className={PRIMARY + ' mt-3 w-full'} onClick={() => changeAiControl({ enabled: !aiControl.enabled, emergencyStop: false })} disabled={aiControl.emergencyStop}>
            {aiControl.enabled ? 'إيقاف الروبوتات' : 'تفعيل تجريبي محلي'}
          </button>
        </article>
        <article className="rounded-2xl border border-rose-400/20 bg-rose-500/[.06] p-4">
          <p className="text-xs text-rose-200/70">زر إيقاف الطوارئ</p>
          <p className="mt-2 text-lg font-bold text-rose-100">{aiControl.emergencyStop ? 'الإيقاف مفعل' : 'الطوارئ غير مفعلة'}</p>
          <button className={DANGER + ' mt-3 w-full'} onClick={() => changeAiControl({ emergencyStop: true, enabled: false })}>إيقاف جميع الروبوتات فورًا</button>
          <button className={BTN + ' mt-2 w-full'} onClick={() => changeAiControl({ emergencyStop: false })}>رفع حالة الطوارئ</button>
        </article>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
        <h3 className="mb-3 font-bold">التحكم في الوظائف</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ['welcome','الترحيب التلقائي'],['text','الردود الكتابية'],['voice','الردود الصوتية'],['quizzes','المسابقات والألغاز'],
            ['autoInteraction','التفاعل التلقائي'],['translation','الترجمة'],['learningMemory','الذاكرة التعليمية'],['quietMode','احترام وضع الصمت'],
          ].map(([key,label]) => <label key={key} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 p-3 text-sm">
            <span>{label}</span><input type="checkbox" checked={!!aiControl.features?.[key]} onChange={e => changeAiControl({ features: { [key]: e.target.checked } })} className="h-4 w-4 accent-violet-500"/>
          </label>)}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="الحد الأقصى للروبوتات النشطة" type="number" value={String(aiControl.maxActiveBots || 5)} onChange={v => changeAiControl({ maxActiveBots: Math.max(1, Math.min(100, Number(v) || 1)) })}/>
          <Field label="بداية النشاط" type="time" value={aiControl.activeHours?.from || '08:00'} onChange={v => changeAiControl({ activeHours: { from: v } })}/>
          <Field label="نهاية النشاط" type="time" value={aiControl.activeHours?.to || '23:00'} onChange={v => changeAiControl({ activeHours: { to: v } })}/>
        </div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4">
        <h3 className="font-bold">حدود الوصول والخصوصية</h3>
        <ul className="mt-2 list-disc space-y-2 pr-5 text-xs leading-6 text-white/60">
          <li>لا توجد أي واجهة في هذه الطبقة لقراءة أرصدة العملات أو سجلات الشحن.</li>
          <li>لا توجد صلاحيات لشحن العملات أو التحويل أو السحب أو تعديل الحسابات أو حظر الأعضاء.</li>
          <li>لا يسمح بعرض أرقام الهواتف أو البريد أو كلمات المرور أو المحادثات الخاصة.</li>
          <li>المعرفة التعليمية الحالية ثابتة ومحدودة بشرح وظائف التطبيق.</li>
          <li>الصوت المباشر والاشتراكات المدفوعة وإحصائيات الاستهلاك تحتاج خادمًا آمنًا وتكاملًا لاحقًا.</li>
        </ul>
      </div>
    </section>}

    {tab === 'users' && <section className="space-y-3">
      {filteredAccounts.map(account => <article key={account.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold">{titleOf(account)}</p><p className="mt-1 break-all text-xs text-white/45">{account.phone || account.email || 'لا توجد وسيلة اتصال'}</p><p className="mt-1 text-[11px] text-white/40">الرصيد: {balanceFor(account.id).toLocaleString('ar-EG')} · {account.role || 'user'} · {isBanned(account) ? 'محظور' : account.active === false ? 'موقوف' : 'نشط'}</p>{isBanned(account) && <p className="mt-1 text-[11px] text-rose-200">{account.permanentBan ? 'حظر نهائي' : 'ينتهي: ' + dateOf(account.bannedUntil)} · {account.banReason || ''}</p>}</div>{account.role === 'owner' && <Crown className="text-amber-300"/>}</div>
        <div className="mt-3 flex flex-wrap gap-2"><button className={BTN} onClick={() => setSelectedUserId(selectedUserId === account.id ? '' : account.id)}><Eye size={14} className="inline"/> تفاصيل وسجلات</button>{account.role !== 'owner' && <><select className="max-w-[125px] rounded-lg border border-white/10 bg-[#171222] px-2 text-xs" value={banDuration} onChange={e => setBanDuration(e.target.value)}><option value="1">ساعة</option><option value="6">6 ساعات</option><option value="24">يوم</option><option value="168">7 أيام</option><option value="720">30 يوم</option><option value="permanent">نهائي</option></select><button className={DANGER} onClick={() => banAccount(account)}><Ban size={14} className="inline"/> حظر</button><button className={BTN} onClick={() => unbanAccount(account)}>رفع الحظر</button><button className={BTN} onClick={() => toggleAccount(account)}>{account.active === false ? 'تفعيل الحساب' : 'إيقاف الحساب'}</button><button className={BTN} onClick={() => { setPhone(account.phone || ''); setTab('phoneBans'); setQuery('') }} disabled={!account.phone}>حظر الهاتف</button></>}</div>
        {selectedUserId === account.id && <div className="mt-4 space-y-3 border-t border-white/10 pt-3">
          <div className="grid grid-cols-2 gap-2 text-xs text-white/60"><div>رقم الحساب: {account.id}</div><div>تاريخ التسجيل: {dateOf(account.createdAt)}</div><div>البريد: {account.email || '—'}</div><div>الهاتف: {account.phone || selectedProfile?.phone || '—'}</div><div>اسم الملف: {selectedProfile?.name || '—'}</div><div>الوكالة: {selectedProfile?.agencyName || '—'}</div><div>صفة المضيف: {selectedProfile?.isHost ? 'نعم' : 'لا'}</div><div>عدد السجلات: {userHistory.length}</div></div>
          <div className="rounded-xl bg-black/20 p-3"><p className="mb-2 text-sm font-bold">كل سجلات المستخدم</p>{userHistory.length ? userHistory.map((row, i) => <div key={row.collection + (row.id || i)} className="border-t border-white/5 py-2 text-xs"><div className="flex justify-between gap-2"><b>{row.collection} · {row.kind || row.type || row.status || 'سجل'}</b><span className="text-white/35">{dateOf(row.createdAt || row.updatedAt)}</span></div><p className="mt-1 text-white/55">{row.note || row.name || row.packageName || row.text || row.amount || row.status || row.id}</p></div>) : <Empty text="لا توجد سجلات مرتبطة بهذا الحساب."/>}</div>
        </div>}
      </article>)}{!filteredAccounts.length && <Empty text="لا يوجد مستخدمون محفوظون على هذا الجهاز."/>}
    </section>}

    {tab === 'phoneBans' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">حظر رقم هاتف</h3><Field label="رقم الهاتف" value={phone} onChange={setPhone} placeholder="01xxxxxxxxx أو +20..."/><div className="mt-3 grid grid-cols-2 gap-2"><SelectField label="مدة الحظر" value={phoneBanDuration} onChange={setPhoneBanDuration}><option value="1">ساعة</option><option value="6">6 ساعات</option><option value="24">يوم</option><option value="168">7 أيام</option><option value="720">30 يوم</option><option value="permanent">نهائي</option></SelectField><Field label="سبب الحظر" value={reason} onChange={setReason} placeholder="سبب واضح"/></div><button className={PRIMARY + ' mt-3 w-full'} onClick={() => { if (!reason.trim()) { message('اكتب سبب الحظر.'); return } banPhone(phone, phoneBanDuration, reason.trim()); setPhone(''); setReason('') }}>حظر الرقم</button></div>{phoneBansFiltered.map(row => <article key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b dir="ltr">{row.phone}</b><p className="mt-1 text-xs text-white/45">{row.permanent ? 'حظر نهائي' : 'ينتهي: ' + dateOf(row.bannedUntil)} · {row.reason}</p></div><button className={BTN} onClick={() => unbanPhone(row)}>رفع الحظر</button></article>)}{!phoneBansFiltered.length && <Empty text="لا توجد أرقام محظورة."/>}</section>}

    {tab === 'agencies' && <section className="space-y-3">
      <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إنشاء وكالة جديدة</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="اسم الوكالة" value={agencyForm.name} onChange={v => setAgencyForm({ ...agencyForm, name: v })}/><Field label="ID مالك الوكالة" value={agencyForm.ownerId} onChange={v => setAgencyForm({ ...agencyForm, ownerId: v.trim() })} placeholder="أدخل ID المستخدم"/><Field label="المدينة" value={agencyForm.city} onChange={v => setAgencyForm({ ...agencyForm, city: v })}/><Field label="هاتف التواصل" value={agencyForm.contactPhone} onChange={v => setAgencyForm({ ...agencyForm, contactPhone: v })}/><div className="sm:col-span-2"><Field label="نبذة الوكالة" value={agencyForm.about} onChange={v => setAgencyForm({ ...agencyForm, about: v })}/></div></div><button className={PRIMARY + ' mt-3 w-full'} onClick={createAgency}><Plus size={14} className="inline"/> إنشاء الوكالة</button></div>
      {agencies.filter(a => JSON.stringify(a).toLowerCase().includes(query.toLowerCase())).map(agency => {
        const members = profiles.filter(p => p.agencyId === agency.id)
        const agencyAgents = members.filter(p => p.role === 'agent')
        const agencyHostsRows = members.filter(p => p.isHost || p.role === 'host')
        return <article key={agency.id} className="rounded-2xl border border-white/10 bg-white/[.035] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{agency.name}</h3><p className="mt-1 text-xs text-white/45">{agency.city || '—'} · الكود: {agency.code || '—'}</p><p className="mt-1 text-xs text-white/45">المالك: {nameFor(agency.ownerId)} · {agency.contactPhone || 'بدون هاتف'}</p><p className="mt-1 text-xs text-white/45">مندوبون: {agencyAgents.length} · مضيفون: {agencyHostsRows.length} · الحالة: {agency.status || 'pending'}</p></div><Building2 className="text-violet-200"/></div><div className="mt-3 grid grid-cols-2 gap-2 text-xs">{members.map(p => <div key={p.id} className="rounded-lg bg-black/20 p-2">{p.name || nameFor(p.userId)} <span className="text-white/35">({p.role === 'agent' ? 'مندوب' : p.isHost ? 'مضيف' : 'عضو'})</span></div>)}</div><div className="mt-3 flex flex-wrap gap-2"><button className={BTN} onClick={() => editAgencyName(agency)}><Edit3 size={13} className="inline"/> تعديل الاسم</button><button className={BTN} onClick={() => updateAgency(agency, { status: agency.status === 'active' ? 'suspended' : 'active' }, agency.status === 'active' ? 'إيقاف وكالة' : 'تفعيل وكالة')}>{agency.status === 'active' ? 'إيقاف الوكالة' : 'تفعيل الوكالة'}</button><button className={BTN} onClick={() => updateAgency(agency, { status: 'closed', closedAt: new Date().toISOString() }, 'إغلاق وكالة')}>إغلاق الوكالة</button><button className={BTN} onClick={() => updateAgency(agency, { status: 'active', closedAt: null }, 'إعادة فتح وكالة')}>إعادة فتح</button><button className={DANGER} onClick={() => deleteAgency(agency)}><Trash2 size={13} className="inline"/> حذف نهائي</button><button className={PRIMARY} onClick={() => { setTab('agents'); setAgentAgencyId(agency.id) }}>إدارة أفراد الوكالة</button></div></article>
      })}{!agencies.length && <Empty text="لا توجد وكالات حتى الآن. يمكنك إنشاء أول وكالة من النموذج أعلاه."/>}
    </section>}

    {tab === 'agents' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إضافة مندوب إلى وكالة</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="ID المستخدم" value={agentUserId} onChange={setAgentUserId} placeholder="أدخل ID المستخدم"/><Field label="ID الوكالة" value={agentAgencyId} onChange={setAgentAgencyId} placeholder="أدخل ID الوكالة"/></div><button className={PRIMARY + ' mt-3 w-full'} onClick={addAgent}><UserPlus size={14} className="inline"/> إضافة المندوب</button></div>{agentAccounts.filter(p => JSON.stringify(p).toLowerCase().includes(query.toLowerCase())).map(p => <article key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b>{p.name || titleOf(p.account)}</b><p className="mt-1 text-xs text-white/45">{p.account.phone || p.account.email || '—'} · {agencies.find(a => a.id === p.agencyId)?.name || p.agencyName || 'بدون وكالة'}</p></div><button className={DANGER} onClick={() => removeAgent(p)}>إزالة من الوكالة</button></article>)}{!agentAccounts.length && <Empty text="لا يوجد مندوبون مرتبطون بوكالات."/>}</section>}

    {tab === 'hosts' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إضافة مضيف</h3><Field label="ID المستخدم" value={hostUserId} onChange={setHostUserId} placeholder="أدخل ID المستخدم"/><button className={PRIMARY + ' mt-3 w-full'} onClick={addHost}><UserPlus size={14} className="inline"/> تعيين كمضيف</button></div>{accounts.filter(a => JSON.stringify(a).toLowerCase().includes(query.toLowerCase())).map(a => { const p = profileFor(a.id); const roomCount = rooms.filter(r => r.hostId === a.id).length; return <article key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b>{titleOf(a)}</b><p className="mt-1 text-xs text-white/45">{a.phone || a.email || '—'} · غرف يستضيفها: {roomCount} · {p?.isHost ? 'مضيف' : 'ليس مضيفًا'}</p></div><button className={BTN} onClick={() => p ? toggleHost(p) : assignProfile(a, { isHost: true, hostEnabled: true }, 'تعيين مضيف')}>{p?.isHost ? 'إلغاء صفة المضيف' : 'تعيين مضيف'}</button></article>})}</section>}

    {tab === 'agencyHosts' && <section className="space-y-2">{agencyHosts.filter(p => JSON.stringify(p).toLowerCase().includes(query.toLowerCase())).map(p => <article key={p.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="mb-2 flex items-center justify-between gap-3"><div><b>{p.name || nameFor(p.userId)}</b><p className="mt-1 text-xs text-white/45">{accountFor(p.userId)?.phone || accountFor(p.userId)?.email || ''}</p></div><button className={BTN} onClick={() => toggleHost(p)}>إلغاء صفة المضيف</button></div><Field label="ID الوكالة المرتبط بها" value={p.agencyId || ''} onChange={v => linkHostToAgency(p, v.trim())} placeholder="ID الوكالة أو اتركه فارغًا لفك الربط"/></article>)}{!agencyHosts.length && <Empty text="لا توجد حسابات مضيفين. أضف مضيفًا من قسم المضيفين أولًا."/>}</section>}

    {tab === 'rooms' && <section className="space-y-2">{rooms.filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase())).map(room => <article key={room.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="mb-3 flex items-start justify-between"><div><b>{room.name || 'غرفة بدون اسم'}</b><p className="mt-1 text-xs text-white/45">المعرف: {room.id} · المضيف: {room.hostName || nameFor(room.hostId)}</p><p className="mt-1 text-xs text-white/45">الحالة: {room.status || (room.closed ? 'مغلقة' : 'متاحة')}</p></div><Mic2 className="text-violet-200"/></div><Field label="ID مضيف الغرفة (اتركه فارغًا لإزالة المضيف)" value={room.hostId || ''} onChange={v => assignRoomHost(room, v.trim())} placeholder="أدخل ID المستخدم"/></article>)}{!rooms.length && <Empty text="لا توجد غرف محفوظة."/>}</section>}

    {tab === 'payouts' && <section className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[.04] p-4">
        <div><h3 className="font-bold">مراجعة طلبات السحب النقدي</h3><p className="mt-1 text-xs text-white/45">المبالغ بالجنيه المصري. هذه مستحقات نقدية منفصلة عن عملات التطبيق.</p></div>
        <button className={BTN} onClick={loadPayouts} disabled={payoutLoading}><RefreshCw size={15} className={payoutLoading ? 'animate-spin' : ''}/> تحديث</button>
      </div>
      {!API_BASE && <div className="rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3 text-sm text-amber-100">السيرفر غير مضبوط في هذا البناء. اضبط VITE_API_BASE لعرض الطلبات الفعلية.</div>}
      {payoutItems.map(item => <article key={item._id} className="space-y-3 rounded-2xl border border-white/10 bg-white/[.04] p-4">
        <div className="flex items-start justify-between gap-3"><div><b>{nameFor(String(item.userId))}</b><p className="mt-1 break-all text-[11px] text-white/40">{String(item.userId)} · {dateOf(item.createdAt)}</p></div><span className={'rounded-lg px-2 py-1 text-xs ' + (item.status === 'pending' ? 'bg-amber-400/10 text-amber-200' : item.status === 'paid' ? 'bg-emerald-400/10 text-emerald-200' : item.status === 'rejected' ? 'bg-rose-400/10 text-rose-200' : 'bg-violet-400/10 text-violet-200')}>{({pending:'معلق',approved:'معتمد',rejected:'مرفوض',paid:'مدفوع'})[item.status] || item.status}</span></div>
        <div className="grid grid-cols-2 gap-2 text-xs text-white/60"><p>المبلغ: <b className="text-white">{(Number(item.amountMinor || 0) / 100).toLocaleString('ar-EG', {minimumFractionDigits:2})} جنيه</b></p><p>الطريقة: {item.payoutMethod === 'mobile_wallet' ? 'محفظة إلكترونية' : 'تحويل بنكي'}</p><p className="col-span-2 break-words">بيانات الاستلام: <b dir="auto">{item.payoutDetails}</b></p>{item.reviewNote && <p className="col-span-2">ملاحظة المراجعة: {item.reviewNote}</p>}{item.paymentReference && <p className="col-span-2">مرجع الدفع: {item.paymentReference}</p>}</div>
        {item.status === 'pending' && <div className="flex flex-wrap gap-2"><button className={PRIMARY} disabled={!!busy} onClick={() => reviewPayout(item,'approve')}>اعتماد الطلب</button><button className={DANGER} disabled={!!busy} onClick={() => reviewPayout(item,'reject')}>رفض وإرجاع الرصيد</button></div>}
        {item.status === 'approved' && <button className={PRIMARY} disabled={!!busy} onClick={() => markPayoutPaid(item)}>تسجيل التحويل كمدفوع</button>}
      </article>)}
      {!payoutItems.length && !payoutLoading && API_BASE && <Empty text="لا توجد طلبات سحب مسجلة على السيرفر."/>}
      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[.035] p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-bold">سجل تدقيق قرارات السحب</h3><p className="mt-1 text-xs text-white/40">سجل إداري للقبول والرفض وتسجيل الدفع.</p></div><button className={BTN} onClick={loadPayoutAudit} disabled={payoutAuditLoading}><RefreshCw size={14} className={payoutAuditLoading ? 'inline animate-spin' : 'inline'}/> تحديث السجل</button></div>
        {payoutAuditItems.map(entry => <article key={entry._id} className="mb-2 rounded-xl border border-white/10 bg-black/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{({ 'withdrawal.approved':'اعتماد طلب سحب', 'withdrawal.rejected':'رفض طلب سحب', 'withdrawal.paid':'تسجيل الدفع' })[entry.action] || entry.action}</b><span className="text-[11px] text-white/40">{dateOf(entry.createdAt)}</span></div><p className="mt-1 break-all text-[11px] text-white/40">رقم الطلب: {String(entry.withdrawalId || '—')} · المسؤول: {String(entry.actorId || '—')}</p>{entry.note && <p className="mt-2 text-xs text-white/65">الملاحظة: {entry.note}</p>}{entry.paymentReference && <p className="mt-1 break-all text-xs text-emerald-200">مرجع الدفع: {entry.paymentReference}</p>}</article>)}
        {!payoutAuditItems.length && !payoutAuditLoading && API_BASE && <Empty text="لا توجد قرارات مسجلة في سجل التدقيق."/>}
      </div>
    </section>}

    {tab === 'wallet' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">تعديل رصيد مستخدم</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="ID المستخدم" value={walletUserId} onChange={setWalletUserId} placeholder="أدخل ID المستخدم"/><SelectField label="العملية" value={walletMode} onChange={setWalletMode}><option value="grant">إضافة عملات</option><option value="deduct">خصم عملات</option></SelectField><Field label="عدد العملات" value={walletAmount} onChange={setWalletAmount} type="number"/><Field label="سبب العملية" value={walletReason} onChange={setWalletReason}/></div><button className={PRIMARY + ' mt-3 w-full'} onClick={adjustWallet}><Coins size={14} className="inline"/> تنفيذ وتسجيل الحركة</button></div><div className="space-y-2">{walletRows.filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase())).slice().reverse().map(r => <article key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[.035] p-3"><div className="min-w-0"><b>{nameFor(r.userId)}</b><p className="mt-1 text-xs text-white/45">{r.kind || 'حركة'} · {r.note || '—'} · {dateOf(r.createdAt)}</p></div><b className={Number(r.amount) < 0 ? 'text-rose-300' : 'text-emerald-300'} dir="ltr">{Number(r.amount) > 0 ? '+' : ''}{Number(r.amount || 0).toLocaleString('en-US')}</b></article>)}{!walletRows.length && <Empty text="لا توجد حركات محفظة."/>}</div></section>}

    {tab === 'userTopup' && <section className="space-y-3">
      <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[.04] p-4">
        <h3 className="mb-3 font-bold">شحن رصيد مستخدم</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ID المستخدم" value={walletUserId} onChange={setWalletUserId} placeholder="أدخل ID المستخدم"/>
          <Field label="عدد العملات المراد شحنها" value={walletAmount} onChange={setWalletAmount} type="number"/>
          <div className="sm:col-span-2"><Field label="سبب الشحن / رقم العملية" value={walletReason} onChange={setWalletReason} placeholder="مثال: شحن يدوي بعد استلام الدفع"/></div>
        </div>
        {!accounts.some(a => a.role !== 'owner') && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3 text-xs leading-6 text-amber-100">لا توجد حسابات مستخدمين عادية على هذا الجهاز حتى الآن. سجّل حسابًا جديدًا من شاشة التطبيق على نفس الجهاز، ثم ارجع إلى هنا واضغط تحديث. حساب المالك لا يظهر ضمن قائمة الشحن.</p>}
        {walletUserId && <p className="mt-3 text-sm text-white/65">الرصيد الحالي: <b className="text-emerald-300">{balanceFor(walletUserId).toLocaleString('ar-EG')} عملة</b></p>}
        <button disabled={!accounts.some(a => a.id === walletUserId && a.role !== 'owner')} className={PRIMARY + ' mt-3 w-full'} onClick={rechargeUser}><ArrowUpCircle size={14} className="inline"/> تأكيد شحن المستخدم</button>
      </div>
      <h3 className="font-bold">سجل شحن المستخدمين</h3>
      {walletRows.filter(r => ['admin_topup','topup','grant'].includes(r.kind) && JSON.stringify(r).toLowerCase().includes(query.toLowerCase())).slice().reverse().map(r => <article key={r.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="flex items-center justify-between gap-2"><b>{nameFor(r.userId)}</b><b className="text-emerald-300">+{Number(r.amount || 0).toLocaleString('ar-EG')}</b></div><p className="mt-1 text-xs text-white/45">{r.note || r.kind} · {dateOf(r.createdAt)}</p></article>)}
      {!walletRows.some(r => ['admin_topup','topup','grant'].includes(r.kind)) && <Empty text="لا توجد عمليات شحن مستخدمين حتى الآن."/>}
    </section>}

    {tab === 'agencyTopup' && <section className="space-y-3">
      <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[.04] p-4">
        <h3 className="mb-3 font-bold">شحن / خصم رصيد وكالة</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ID وكالة الشحن" value={agencyWalletId} onChange={setAgencyWalletId} placeholder="أدخل ID الوكالة"/>
          <SelectField label="نوع العملية" value={agencyWalletMode} onChange={setAgencyWalletMode}><option value="grant">إضافة رصيد للوكالة</option><option value="deduct">خصم من رصيد الوكالة</option></SelectField>
          <Field label="قيمة العملية" value={agencyWalletAmount} onChange={setAgencyWalletAmount} type="number"/>
          <Field label="سبب العملية / رقم التحويل" value={agencyWalletReason} onChange={setAgencyWalletReason}/>
        </div>
        {agencyWalletId && <p className="mt-3 text-sm text-white/65">رصيد الوكالة الحالي: <b className="text-amber-200">{agencyBalanceFor(agencyWalletId).toLocaleString('ar-EG')}</b></p>}
        <button className={PRIMARY + ' mt-3 w-full'} onClick={adjustAgencyWallet}><Coins size={14} className="inline"/> تنفيذ عملية رصيد الوكالة</button>
      </div>
      <h3 className="font-bold">أرصدة الوكالات</h3>
      {agencies.filter(a => JSON.stringify(a).toLowerCase().includes(query.toLowerCase())).map(a => <article key={a.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="flex items-center justify-between gap-2"><b>{a.name}</b><b className="text-amber-200">{agencyBalanceFor(a.id).toLocaleString('ar-EG')}</b></div><p className="mt-1 text-xs text-white/45">المالك: {a.ownerName || nameFor(a.ownerId)} · {a.code || a.id} · {a.status || '—'}</p><p className="mt-1 text-xs text-white/45">عدد المندوبين: {agents.filter(p => p.agencyId === a.id).length} · المضيفون: {hosts.filter(p => p.agencyId === a.id).length}</p></article>)}
      <h3 className="mt-4 font-bold">سجل حركات أرصدة الوكالات</h3>
      {agencyWalletRows.filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase())).slice().reverse().map(r => <article key={r.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="flex items-center justify-between gap-2"><b>{r.agencyName || agencies.find(a => a.id === r.agencyId)?.name || r.agencyId}</b><b className={Number(r.amount) < 0 ? 'text-rose-300' : 'text-emerald-300'}>{Number(r.amount) > 0 ? '+' : ''}{Number(r.amount || 0).toLocaleString('ar-EG')}</b></div><p className="mt-1 text-xs text-white/45">{r.note || r.kind} · {dateOf(r.createdAt)}</p></article>)}
      {!agencyWalletRows.length && <Empty text="لا توجد حركات مالية للوكالات بعد."/>}
    </section>}

    {tab === 'requests' && <section className="space-y-2">{allRequests.map(row => <article key={row.collectionName + row.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="flex items-start justify-between gap-2"><div><b>{row.type === 'topup' ? 'طلب شحن' : row.collectionName === '__pending_payments' ? 'طلب عضوية VIP' : row.type === 'agent' ? 'طلب انضمام مندوب' : row.type || 'طلب'}</b><p className="mt-1 text-xs text-white/45">{nameFor(row.userId)} · {row.userId}</p><p className="mt-1 text-xs text-white/60">{row.packageName || row.tierId || row.note || ''}</p><p className="mt-1 text-xs text-white/45">{row.type === 'topup' ? 'عملات: ' + (row.coins || 0) + ' · السعر: ' + (row.price || 0) : 'القيمة: ' + (row.amount || '—')}</p><p className="mt-1 text-[11px] text-white/35">{row.payerNumber || row.method || ''} · {dateOf(row.createdAt)}</p>{row.receiptUrl && <a className="mt-2 inline-block text-xs text-violet-300 underline" href={row.receiptUrl} target="_blank" rel="noreferrer">عرض إيصال الدفع</a>}</div><span className="text-xs text-amber-200">{row.status}</span></div>{row.status === 'pending' && <div className="mt-3 flex gap-2"><button className={PRIMARY} onClick={() => row.collectionName === '__pending_payments' ? decideMembership(row, 'approved') : decideRequest(row, 'approved')}><Check size={13} className="inline"/> اعتماد</button><button className={DANGER} onClick={() => row.collectionName === '__pending_payments' ? decideMembership(row, 'rejected') : decideRequest(row, 'rejected')}><X size={13} className="inline"/> رفض</button></div>}</article>)}{!allRequests.length && <Empty text="لا توجد طلبات مطابقة."/>}</section>}

    {tab === 'gifts' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إضافة هدية</h3><div className="grid grid-cols-3 gap-2"><Field label="اسم الهدية" value={giftForm.name} onChange={v => setGiftForm({ ...giftForm, name: v })}/><Field label="الرمز" value={giftForm.emoji} onChange={v => setGiftForm({ ...giftForm, emoji: v })}/><Field label="السعر بالعملات" value={giftForm.price} onChange={v => setGiftForm({ ...giftForm, price: v })} type="number"/></div><button className={PRIMARY + ' mt-3 w-full'} onClick={addGift}><Plus size={14} className="inline"/> إضافة الهدية</button></div>{gifts.map(g => <article key={g.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b>{g.emoji || '🎁'} {g.name}</b><p className="mt-1 text-xs text-white/45">السعر: {g.price} عملة · {g.active === false ? 'موقوفة' : 'نشطة'}</p></div><div className="flex gap-2"><button className={BTN} onClick={() => saveRow('gifts', { ...g, active: g.active === false }, g.id)}>{g.active === false ? 'تفعيل' : 'إيقاف'}</button><button className={DANGER} onClick={async () => { if (window.confirm('حذف الهدية؟')) { await removeRow('gifts', g.id); log('حذف هدية', g, 'حذف من لوحة المالك') } }}>حذف</button></div></article>)}{!gifts.length && <Empty text="لا توجد هدايا. أضف الهدايا من النموذج."/>}</section>}

    {tab === 'giftSplits' && <section className="space-y-3">
      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/[.06] p-4">
        <div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">توزيع أرباح الهدايا</h3><p className="mt-1 text-xs text-white/55">إعداد مركزي محفوظ على السيرفر، خاص بالمالك فقط.</p></div><button className={BTN} onClick={loadGiftSplits} disabled={giftSplitLoading}><RefreshCw size={15} className="inline"/> تحديث</button></div>
        {giftSplitLoading ? <p className="py-5 text-sm text-white/50">جارٍ تحميل إعدادات السيرفر…</p> : <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-sm font-semibold">{giftSplitData?.enabled ? 'توجد نسب سارية حاليًا' : 'لا توجد نسب سارية — التوزيع غير مفعّل'}</p>{giftSplitData?.active && <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs"><div><b className="block text-lg text-emerald-200">{(giftSplitData.active.hostBps / 100).toFixed(2)}%</b><span className="text-white/45">المضيف</span></div><div><b className="block text-lg text-amber-200">{(giftSplitData.active.agencyBps / 100).toFixed(2)}%</b><span className="text-white/45">الوكالة</span></div><div><b className="block text-lg text-violet-200">{(giftSplitData.active.platformBps / 100).toFixed(2)}%</b><span className="text-white/45">المنصة</span></div></div>}{!giftSplitData && <p className="mt-2 text-xs text-amber-200">تعذر جلب الحالة من السيرفر. لا تحفظ إعدادات قبل نجاح الاتصال.</p>}</div>}
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-2 font-bold">إصدار نسب جديدة</h3><p className="mb-3 text-xs leading-6 text-white/45">أدخل النسب بنفسك. يجب أن يكون المجموع 100%. الإصدار الجديد لا يغيّر نسب العمليات السابقة، ولا يفعّل احتساب الهدايا تلقائيًا قبل اكتمال معاملة الهدايا الآمنة.</p>
        <div className="grid grid-cols-3 gap-2"><Field label="نسبة المضيف %" type="number" value={giftSplitForm.host} onChange={v => setGiftSplitForm(old => ({ ...old, host: v }))}/><Field label="نسبة الوكالة %" type="number" value={giftSplitForm.agency} onChange={v => setGiftSplitForm(old => ({ ...old, agency: v }))}/><Field label="نسبة المنصة %" type="number" value={giftSplitForm.platform} onChange={v => setGiftSplitForm(old => ({ ...old, platform: v }))}/></div>
        <div className="mt-3"><Field label="تاريخ ووقت السريان" type="datetime-local" value={giftSplitForm.effectiveAt} onChange={v => setGiftSplitForm(old => ({ ...old, effectiveAt: v }))}/></div>
        <p className="mt-2 text-xs text-white/50">المجموع الحالي: {['host','agency','platform'].reduce((sum, key) => sum + (Number(giftSplitForm[key]) || 0), 0).toFixed(2)}%</p>
        <button className={PRIMARY + ' mt-3 w-full'} onClick={saveGiftSplit} disabled={giftSplitSaving || giftSplitLoading || !giftSplitData}><Save size={14} className="inline"/> {giftSplitSaving ? 'جارٍ الحفظ…' : 'حفظ نسب التوزيع على السيرفر'}</button>
      </div>
      {!!giftSplitData?.scheduled?.length && <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">نسب مجدولة</h3>{giftSplitData.scheduled.map(item => <article key={item._id} className="border-b border-white/5 py-2 text-xs last:border-0"><p className="text-white/70">{dateOf(item.effectiveAt)}</p><p className="mt-1 text-white/50">المضيف {(item.hostBps / 100).toFixed(2)}% · الوكالة {(item.agencyBps / 100).toFixed(2)}% · المنصة {(item.platformBps / 100).toFixed(2)}%</p></article>)}</div>}
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/[.05] p-3 text-xs leading-6 text-amber-100/80">تنبيه: كتالوج الهدايا والإرسال الحالي ما زالا محليين. هذه الشاشة تحفظ سياسة التوزيع فقط؛ لا تخصم العملات ولا تصرف أرباحًا، ولن تغيّر حركة الهدايا الحالية.</div>
    </section>}

    {tab === 'packages' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إضافة باقة عملات</h3><div className="grid grid-cols-3 gap-2"><Field label="اسم الباقة" value={packageForm.name} onChange={v => setPackageForm({ ...packageForm, name: v })}/><Field label="عدد العملات" value={packageForm.coins} onChange={v => setPackageForm({ ...packageForm, coins: v })} type="number"/><Field label="السعر" value={packageForm.price} onChange={v => setPackageForm({ ...packageForm, price: v })} type="number"/></div><button className={PRIMARY + ' mt-3 w-full'} onClick={addPackage}><Plus size={14} className="inline"/> إضافة الباقة</button></div>{packages.map(p => <article key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b>{p.name}</b><p className="mt-1 text-xs text-white/45">{Number(p.coins || 0).toLocaleString('ar-EG')} عملة · {p.price} · {p.active === false ? 'موقوفة' : 'نشطة'}</p></div><div className="flex gap-2"><button className={BTN} onClick={() => saveRow('packages', { ...p, active: p.active === false }, p.id)}>{p.active === false ? 'تفعيل' : 'إيقاف'}</button><button className={BTN} onClick={async () => { const price = window.prompt('السعر الجديد', String(p.price || 0)); if (price != null && Number.isFinite(Number(price)) && Number(price) >= 0) { await saveRow('packages', { ...p, price: Number(price) }, p.id); log('تعديل سعر باقة', p, 'تعديل من لوحة المالك') } }}>تعديل السعر</button><button className={DANGER} onClick={async () => { if (window.confirm('حذف الباقة؟')) await removeRow('packages', p.id) }}>حذف</button></div></article>)}{!packages.length && <Empty text="لا توجد باقات عملات. أضف الباقات من النموذج."/>}</section>}

    {tab === 'vip' && <section className="space-y-3"><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">إضافة مستوى VIP</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><Field label="المعرف" value={tierForm.id} onChange={v => setTierForm({ ...tierForm, id: v })}/><Field label="اسم المستوى" value={tierForm.name} onChange={v => setTierForm({ ...tierForm, name: v })}/><Field label="السعر" value={tierForm.price} onChange={v => setTierForm({ ...tierForm, price: v })} type="number"/><Field label="العملة" value={tierForm.currency} onChange={v => setTierForm({ ...tierForm, currency: v })}/><SelectField label="مدة العضوية" value={tierForm.period} onChange={v => setTierForm({ ...tierForm, period: v })}><option value="month">شهر</option><option value="quarter">3 أشهر</option><option value="half_year">6 أشهر</option><option value="year">سنة</option><option value="lifetime">مدى الحياة</option></SelectField></div><button className={PRIMARY + ' mt-3 w-full'} onClick={addTier}>إضافة VIP</button></div><h3 className="font-bold">مستويات العضوية</h3>{tiers.map(t => <article key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3"><div><b>{t.name}</b><p className="mt-1 text-xs text-white/45">{t.id} · {t.price} {t.currency} · {t.period}</p></div><div className="flex gap-2"><button className={BTN} onClick={() => editTier(t)}>تعديل السعر</button><button className={DANGER} onClick={async () => { if (window.confirm('حذف مستوى VIP؟')) await removeRow('__tiers', t.id) }}>حذف</button></div></article>)}<h3 className="mt-4 font-bold">عضويات المستخدمين</h3>{memberships.map(m => <article key={m.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><b>{nameFor(m.userId)}</b><p className="mt-1 text-xs text-white/45">{m.tierId} · {m.status} · تنتهي: {dateOf(m.expiresAt)}</p></article>)}{!memberships.length && <Empty text="لا توجد عضويات مسجلة."/>}</section>}

    {tab === 'messages' && <section className="space-y-2">{(data.messages || []).filter(m => JSON.stringify(m).toLowerCase().includes(query.toLowerCase())).slice().reverse().map(m => <article key={m.id} className="rounded-xl border border-white/10 bg-white/[.04] p-3"><div className="flex justify-between gap-2"><b>{m.userName || nameFor(m.userId)}</b><span className="text-[11px] text-white/35">{dateOf(m.createdAt)}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/75">{m.text || (m.kind === 'voice' ? 'رسالة صوتية' : m.kind || '')}</p><p className="mt-1 text-[11px] text-white/35">غرفة: {m.roomName || m.roomId || '—'} · {m.hidden ? 'مخفية' : 'ظاهرة'}</p><div className="mt-2 flex gap-2"><button className={BTN} onClick={() => saveRow('messages', { ...m, hidden: !m.hidden }, m.id)}>{m.hidden ? 'إظهار الرسالة' : 'إخفاء الرسالة'}</button><button className={DANGER} onClick={async () => { if (window.confirm('حذف الرسالة نهائيًا؟')) { await removeRow('messages', m.id); log('حذف رسالة', m, 'مراجعة محتوى') } }}>حذف</button></div></article>)}{!(data.messages || []).length && <Empty text="لا توجد رسائل محفوظة."/>}</section>}

    {tab === 'reports' && <section><div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat label="حسابات" value={accounts.length} icon={Users}/><Stat label="وكالات نشطة" value={agencies.filter(a => a.status === 'active').length} icon={Building2}/><Stat label="إجمالي طلبات الشحن" value={requests.filter(r => r.type === 'topup').length} icon={ClipboardList}/><Stat label="طلبات الشحن المقبولة" value={requests.filter(r => r.type === 'topup' && r.status === 'approved').length} icon={CheckCircle2}/><Stat label="إجمالي العملات المضافة" value={walletRows.filter(r => Number(r.amount) > 0).reduce((n, r) => n + Number(r.amount), 0)} icon={ArrowUpCircle}/><Stat label="إجمالي العملات المخصومة" value={Math.abs(walletRows.filter(r => Number(r.amount) < 0).reduce((n, r) => n + Number(r.amount), 0))} icon={ArrowDownCircle}/><Stat label="رسائل" value={(data.messages || []).length} icon={MessageSquare}/><Stat label="هدايا مرسلة" value={walletRows.filter(r => r.kind === 'gift_sent').length} icon={Gift}/></div><h3 className="mb-2 mt-5 font-bold">أعلى أرصدة المستخدمين</h3>{accounts.slice().sort((a, b) => balanceFor(b.id) - balanceFor(a.id)).slice(0, 20).map(a => <div key={a.id} className="flex justify-between border-b border-white/5 py-2 text-sm"><span>{titleOf(a)}</span><b>{balanceFor(a.id).toLocaleString('ar-EG')} عملة</b></div>)}</section>}

    {tab === 'settings' && <section className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-3 font-bold">بيانات وإعدادات التطبيق</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="اسم التطبيق" value={settingsForm.appName} onChange={v => setSettingsForm({ ...settingsForm, appName: v })}/><Field label="الإعلان الرئيسي" value={settingsForm.announcement} onChange={v => setSettingsForm({ ...settingsForm, announcement: v })}/><Field label="قناة الدفع" value={settingsForm.payChannel} onChange={v => setSettingsForm({ ...settingsForm, payChannel: v })}/><Field label="اسم مستلم التحويل" value={settingsForm.payName} onChange={v => setSettingsForm({ ...settingsForm, payName: v })}/><Field label="رقم محفظة الدفع" value={settingsForm.payWallet} onChange={v => setSettingsForm({ ...settingsForm, payWallet: v })}/><Field label="الحد الأدنى للشحن" value={settingsForm.minTopup} onChange={v => setSettingsForm({ ...settingsForm, minTopup: v })} type="number"/><div className="sm:col-span-2"><Field label="تعليمات الشحن" value={settingsForm.topupNote} onChange={v => setSettingsForm({ ...settingsForm, topupNote: v })}/></div></div><button className={PRIMARY + ' mt-4 w-full'} onClick={saveSettings}><Save size={14} className="inline"/> حفظ الإعدادات</button></section>}

    {tab === 'data' && <section><div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><h3 className="mb-1 font-bold">مخازن البيانات المحلية</h3><p className="text-xs text-white/45">المجموعات الموجودة وعدد السجلات في كل مجموعة على هذا الجهاز.</p></div><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{collections.map(item => <article key={item.name} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[.035] p-3"><span className="truncate text-sm" dir="auto">{item.name}</span><b className="text-violet-200">{item.count.toLocaleString('ar-EG')}</b></article>)}</div></section>}

    {tab === 'audit' && <section className="space-y-2">{(data.audit || []).map(item => <article key={item.id} className="rounded-xl border border-white/10 bg-white/[.035] p-3"><div className="flex items-center gap-2 text-sm font-semibold text-violet-200"><History size={15}/>{item.action}</div><p className="mt-1 text-xs text-white/50">المستهدف: {item.targetName || item.targetId || '—'} · المنفذ: {item.actorName || 'المالك'}</p><p className="mt-1 text-xs text-white/40">السبب: {item.reason || '—'}</p><p className="mt-1 text-[11px] text-white/35">{dateOf(item.createdAt)}</p></article>)}{!(data.audit || []).length && <Empty text="لا توجد إجراءات مسجلة بعد."/>}</section>}

    <div className="mt-6 flex items-center justify-between border-t border-white/5 pt-3 text-[11px] text-white/30"><span>{currentTab?.label || 'لوحة المالك'}</span><span>تحديث رقم {revision}</span></div>
  </div></div>
}
