import { useState } from 'react'
import { User, LogIn, UserPlus, ShieldCheck, Mic, Gift, Coins, ArrowLeft, Loader2 } from 'lucide-react'
import { auth } from '../lib/auth'
import { useSettings, EAGLE_ART, PENDING_NAME_KEY, stashedName } from '../hooks/useApp'

const PERKS = [
  { icon: Mic, text: 'غرف صوتية مباشرة' },
  { icon: Gift, text: 'هدايا تفاعلية' },
  { icon: Coins, text: 'محفظة عملات' },
]

export default function Landing() {
  const { settings } = useSettings()
  const [name, setName] = useState(() => stashedName())
  const [busy, setBusy] = useState('')

  async function enter() {
    const clean = name.trim()
    try {
      if (clean) localStorage.setItem(PENDING_NAME_KEY, clean.slice(0, 24))
      else localStorage.removeItem(PENDING_NAME_KEY)
    } catch (e) {
      /* ignore */
    }
    setBusy('go')
    try {
      await auth.signIn()
    } catch (e) {
      /* the modal reports its own errors */
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="h-full overflow-y-auto app-bg relative text-white">
      {/* artwork */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[52%] md:h-full md:left-auto md:right-0 md:w-1/2 overflow-hidden">
        <img
          src={EAGLE_ART}
          alt=""
          className="w-full h-full object-cover object-center opacity-80 md:opacity-90 hero-fade"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0613] via-[#0a0613]/45 to-transparent md:bg-gradient-to-l md:from-transparent md:via-[#0a0613]/50 md:to-[#0a0613]" />
        <div className="absolute -inset-x-10 top-10 h-64 rounded-full bg-violet-600/25 blur-[90px]" />
      </div>

      <div className="relative min-h-full flex flex-col justify-end md:justify-center px-5 md:px-10 pt-[calc(env(safe-area-inset-top,0px)+2rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.75rem)]">
        <div className="w-full max-w-md mx-auto md:mx-0 md:max-w-lg md:me-auto lg:ps-10">
          <div className="text-center md:text-right mb-8 animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-[10px] font-bold text-amber-200 mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-live-dot" />
              غرف مباشرة الآن
            </div>
            <h1 className="font-logo text-5xl md:text-6xl leading-none gold-text mb-2">{settings.appName}</h1>
            <p className="text-[11px] tracking-[0.45em] text-amber-200/60 font-semibold">VOICE LIVE</p>
            <p className="text-sm text-white/45 mt-4 leading-relaxed">{settings.tagline}</p>
          </div>

          <div className="animate-fade-up" style={{ animationDelay: '120ms' }}>
            <label className="text-[11px] text-white/40 mb-1.5 block px-1">اسم المستخدم</label>
            <div className="relative mb-3">
              <User size={17} className="absolute top-1/2 -translate-y-1/2 right-4 text-white/35" />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اكتب اسمك في التطبيق"
                maxLength={24}
                className="field pe-4 ps-11 text-right"
              />
            </div>

            <p className="text-[10.5px] text-white/30 leading-relaxed px-1 mb-5">
              الدخول آمن عبر حسابك: البريد الإلكتروني، أو متابعة باستخدام Google / Apple. لا نطلب كلمة مرور داخل
              التطبيق ولا نحتفظ بها.
            </p>

            <button
              onClick={enter}
              disabled={!!busy}
              className="btn-primary w-full py-3.5 flex items-center justify-center gap-2 text-base"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
              تسجيل الدخول
            </button>

            <div className="flex items-center gap-3 my-4">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-[10px] text-white/30">أو</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <button
              onClick={enter}
              disabled={!!busy}
              className="btn-outline-gold w-full py-3.5 flex items-center justify-center gap-2 text-sm font-bold"
            >
              <UserPlus size={17} />
              إنشاء حساب جديد
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
              {PERKS.map(({ icon: Icon, text }) => (
                <span
                  key={text}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-1 text-[10px] text-white/55"
                >
                  <Icon size={11} className="text-violet-300" />
                  {text}
                </span>
              ))}
            </div>

            <p className="flex items-center justify-center gap-1.5 text-[10px] text-white/25 mt-6">
              <ShieldCheck size={12} />
              الدخول يمنحك غرفتك ورصيدك على كل أجهزتك
              <ArrowLeft size={12} />
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
