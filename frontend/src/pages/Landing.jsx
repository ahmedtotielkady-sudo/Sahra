import { useState } from 'react'
import { User, LogIn, UserPlus, ShieldCheck, Mic, Gift, Coins, ArrowLeft, Loader2, Mail, Lock, KeyRound } from 'lucide-react'
import { auth } from '../lib/auth'
import { useSettings, EAGLE_ART, PENDING_NAME_KEY } from '../hooks/useApp'

const PERKS = [
  { icon: Mic, text: 'غرف صوتية مباشرة' },
  { icon: Gift, text: 'هدايا تفاعلية' },
  { icon: Coins, text: 'محفظة عملات' },
]

const ERROR_TEXT = {
  API_NOT_CONFIGURED: 'خادم سهرة لم يتم توصيله بعد. إعداد رابط الخادم مطلوب.',
  NETWORK_ERROR: 'تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.',
  EMAIL_IN_USE: 'هذا البريد مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب.',
  INVALID_CREDENTIALS: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  VALIDATION_ERROR: 'راجع البيانات: كلمة المرور 10 أحرف على الأقل والاسم حرفان على الأقل.',
  INVALID_SERVER_RESPONSE: 'استجابة الخادم غير مكتملة. حاول مرة أخرى.',
  DUPLICATE: 'هذا الحساب موجود بالفعل.',
  OWNER_ALREADY_EXISTS: 'تم إنشاء حساب المالك بالفعل. لا يمكن إنشاء مالك آخر.',
  NOT_FOUND: 'كود المالك غير صحيح.',
  TOO_MANY_BOOTSTRAP_ATTEMPTS: 'محاولات كثيرة. انتظر ساعة ثم حاول مرة أخرى.',
}

export default function Landing() {
  const { settings } = useSettings()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [ownerMode, setOwnerMode] = useState(false)
  const [ownerCode, setOwnerCode] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (!email.trim() || !password || ((mode === 'register' || ownerMode) && name.trim().length < 2) || (ownerMode && !ownerCode.trim())) {
      setError('أكمل جميع البيانات المطلوبة.')
      return
    }
    if ((mode === 'register' || ownerMode) && password.length < 10) {
      setError('كلمة المرور يجب ألا تقل عن 10 أحرف.')
      return
    }
    setBusy(true)
    try {
      if (ownerMode) {
        await auth.bootstrapOwner({ email, password, displayName: name, code: ownerCode })
        setSuccess('تم إنشاء حساب المالك وتسجيل الدخول.');
      } else if (mode === 'register') {
        try { localStorage.setItem(PENDING_NAME_KEY, name.trim().slice(0, 24)) } catch {}
        await auth.signUp({ email, password, displayName: name })
        try { localStorage.removeItem(PENDING_NAME_KEY) } catch {}
        setSuccess('تم إنشاء الحساب وتسجيل دخولك بنجاح.')
      } else {
        await auth.signIn({ email, password })
      }
    } catch (e) {
      setError(ERROR_TEXT[e?.code] || (e?.status === 429 ? 'محاولات كثيرة. انتظر قليلًا ثم حاول.' : 'تعذر إكمال العملية. تحقق من البيانات واتصالك.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto app-bg relative text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[52%] md:h-full md:left-auto md:right-0 md:w-1/2 overflow-hidden">
        <img src={EAGLE_ART} alt="" className="w-full h-full object-cover object-center opacity-80 md:opacity-90 hero-fade" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0613] via-[#0a0613]/45 to-transparent md:bg-gradient-to-l md:from-transparent md:via-[#0a0613]/50 md:to-[#0a0613]" />
        <div className="absolute -inset-x-10 top-10 h-64 rounded-full bg-violet-600/25 blur-[90px]" />
      </div>

      <div className="relative min-h-full flex flex-col justify-end md:justify-center px-5 md:px-10 pt-[calc(env(safe-area-inset-top,0px)+2rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.75rem)]">
        <div className="w-full max-w-md mx-auto md:mx-0 md:max-w-lg md:me-auto lg:ps-10">
          <div className="text-center md:text-right mb-7 animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-[10px] font-bold text-amber-200 mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-live-dot" />
              غرف مباشرة الآن
            </div>
            <h1 className="font-logo text-5xl md:text-6xl leading-none gold-text mb-2">{settings.appName}</h1>
            <p className="text-[11px] tracking-[0.45em] text-amber-200/60 font-semibold">SAHRA LIVE</p>
            <p className="text-sm text-white/45 mt-4 leading-relaxed">{settings.tagline}</p>
            <button type="button" aria-label="دخول المالك" onClick={() => { setOwnerMode(v => !v); setMode('login'); setError(''); setSuccess('') }} className="mt-3 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] text-white/20 hover:text-amber-200/70 transition">
              <ShieldCheck size={12} />
              {ownerMode ? 'إغلاق مدخل المالك' : ' '}
            </button>
          </div>

          <form onSubmit={submit} className="animate-fade-up" style={{ animationDelay: '120ms' }}>
            {!ownerMode && <div className="flex rounded-2xl bg-white/[0.06] border border-white/10 p-1 mb-4">
              <button type="button" onClick={() => { setOwnerMode(false); setMode('login'); setError(''); setSuccess('') }} className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition ${mode === 'login' ? 'bg-violet-500/30 text-white' : 'text-white/45'}`}>
                تسجيل الدخول
              </button>
              <button type="button" onClick={() => { setOwnerMode(false); setMode('register'); setError(''); setSuccess('') }} className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition ${mode === 'register' ? 'bg-violet-500/30 text-white' : 'text-white/45'}`}>
                حساب جديد
              </button>
            </div>}

            {(mode === 'register' || ownerMode) && (
              <label className="block text-[11px] text-white/50 mb-3">
                اسم المستخدم
                <span className="relative block mt-1.5">
                  <User size={17} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/35" />
                  <input value={name} onChange={e => setName(e.target.value)} placeholder="اكتب اسمك" maxLength={60} autoComplete="name" className="field pe-11 ps-4 text-right" />
                </span>
              </label>
            )}

            <label className="block text-[11px] text-white/50 mb-3">
              البريد الإلكتروني
              <span className="relative block mt-1.5">
                <Mail size={17} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/35" />
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" required className="field pe-11 ps-4 text-left" dir="ltr" />
              </span>
            </label>

            <label className="block text-[11px] text-white/50 mb-4">
              كلمة المرور
              <span className="relative block mt-1.5">
                <Lock size={17} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/35" />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'register' || ownerMode ? '10 أحرف على الأقل' : 'أدخل كلمة المرور'} autoComplete={mode === 'register' || ownerMode ? 'new-password' : 'current-password'} minLength={mode === 'register' || ownerMode ? 10 : 1} required className="field pe-11 ps-4 text-left" dir="ltr" />
              </span>
            </label>

            {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2.5 text-xs text-red-200 mb-3">{error}</p>}
            {success && <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-200 mb-3">{success}</p>}

            <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 flex items-center justify-center gap-2 text-base disabled:opacity-60">
              {busy ? <Loader2 size={18} className="animate-spin" /> : mode === 'login' ? <LogIn size={18} /> : <UserPlus size={18} />}
              {busy ? 'جارٍ الاتصال...' : ownerMode ? 'تفعيل حساب المالك' : mode === 'login' ? 'دخول إلى سهرة' : 'إنشاء الحساب'}
            </button>

            <p className="text-[10px] text-white/30 text-center mt-3">
              {ownerMode ? 'كود المالك يتحقق منه الخادم ولا يتم حفظه على جهازك.' : mode === 'register' ? 'سيتم إنشاء حسابك على خادم سهرة وتشفير كلمة المرور.' : 'بيانات الدخول محمية ولا يتم حفظ كلمة المرور على جهازك.'}
            </p>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
            {PERKS.map(({ icon: Icon, text }) => (
              <span key={text} className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-1 text-[10px] text-white/55">
                <Icon size={11} className="text-violet-300" />{text}
              </span>
            ))}
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[10px] text-white/25 mt-6">
            <ShieldCheck size={12} /> حسابك ورصيدك مرتبطان بخدمات سهرة <ArrowLeft size={12} />
          </p>
        </div>
      </div>
    </div>
  )
}
