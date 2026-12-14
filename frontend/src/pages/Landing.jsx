import { useState } from 'react'
import { LogIn, UserPlus, ShieldCheck, Mic, Gift, Coins, Mail, Lock, Loader2, ArrowRight } from 'lucide-react'
import { auth } from '../lib/auth'
import { useSettings } from '../hooks/useApp'

const PERKS = [
  { icon: Mic, text: 'غرف صوتية' },
  { icon: Gift, text: 'هدايا تفاعلية' },
  { icon: Coins, text: 'محفظة عملات' },
]

// Device-local edition: this screen never contacts an authentication server.
export default function Landing() {
  const { settings } = useSettings()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function enter() {
    setError('')
    setBusy(true)
    try {
      await auth.signInLocal(identifier, password, name, mode === 'signup')
    } catch (e) {
      setError(e?.message || 'تعذر تسجيل الدخول')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto relative text-white bg-[#090512]">
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-24 -right-20 w-[27rem] h-[27rem] rounded-full bg-violet-700/25 blur-[100px]" />
        <div className="absolute top-16 right-[-5rem] text-[19rem] leading-none opacity-[0.10] select-none">🦅</div>
        <div className="absolute top-24 right-[-3rem] w-[25rem] h-[25rem] rounded-full border border-amber-300/20 shadow-[0_0_80px_rgba(245,190,80,.12)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#140b25]/35 via-transparent to-[#090512]" />
      </div>
      <div className="relative min-h-full flex flex-col justify-center px-5 pt-[calc(env(safe-area-inset-top,0px)+2rem)] pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]">
        <div className="w-full max-w-md mx-auto">
          <header className="text-center mb-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-4 py-2 text-xs font-bold text-amber-200 mb-5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" /> غرف سهرة المحلية
            </div>
            <h1 className="font-logo text-5xl leading-tight gold-text mb-2">{settings.appName || 'دردشة صوتية'}</h1>
            <p className="text-[11px] tracking-[0.48em] text-amber-200/60 font-semibold">SAHRA LIVE</p>
            <p className="text-sm text-white/50 mt-5">{settings.tagline || 'حيث تلتقي الأصوات وتُصنع الصداقات'}</p>
          </header>

          <div className="rounded-[2rem] border border-white/10 bg-white/[0.055] backdrop-blur-xl p-4 shadow-2xl">
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/25 p-1 mb-6">
              <button onClick={() => { setMode('login'); setError('') }} className={`rounded-xl py-3 font-bold transition ${mode === 'login' ? 'bg-violet-600 text-white shadow-lg' : 'text-white/45'}`}>تسجيل الدخول</button>
              <button onClick={() => { setMode('signup'); setError('') }} className={`rounded-xl py-3 font-bold transition ${mode === 'signup' ? 'bg-violet-600 text-white shadow-lg' : 'text-white/45'}`}>حساب جديد</button>
            </div>

            {mode === 'signup' && <>
              <label className="block text-xs text-white/55 mb-2">اسم المستخدم</label>
              <input className="field mb-4 text-right" value={name} onChange={e => setName(e.target.value)} placeholder="اكتب اسمك" maxLength={24} />
            </>}

            <label className="block text-xs text-white/55 mb-2">البريد الإلكتروني أو رقم الهاتف</label>
            <div className="relative mb-4">
              <Mail size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/35" />
              <input className="field pe-12 text-left" dir="auto" type="text" inputMode="email" autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="name@example.com أو 01012345678" />
            </div>

            <label className="block text-xs text-white/55 mb-2">كلمة المرور</label>
            <div className="relative mb-5">
              <Lock size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/35" />
              <input className="field pe-12 text-right" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="أدخل كلمة المرور" />
            </div>

            {error && <p className="text-sm text-rose-300 mb-4 text-center">{error}</p>}
            <button onClick={enter} disabled={busy} className="btn-primary w-full py-4 flex items-center justify-center gap-3 text-lg rounded-2xl">
              {busy ? <Loader2 size={20} className="animate-spin" /> : mode === 'login' ? <LogIn size={20} /> : <UserPlus size={20} />}
              {mode === 'login' ? 'دخول إلى سهرة' : 'إنشاء حساب محلي'}
              {!busy && <ArrowRight size={18} />}
            </button>
            <p className="text-[10px] text-center text-white/35 mt-4 leading-relaxed">بيانات الحساب محفوظة على هذا الجهاز فقط، ولا تتم مزامنتها مع أجهزة أخرى.</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
            {PERKS.map(({ icon: Icon, text }) => <span key={text} className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] border border-white/10 px-3 py-2 text-[11px] text-white/55"><Icon size={13} className="text-violet-300" />{text}</span>)}
          </div>
          <p className="flex items-center justify-center gap-2 text-[10px] text-white/25 mt-6"><ShieldCheck size={13} /> وضع محلي — لا يوجد خادم خارجي</p>
        </div>
      </div>
    </div>
  )
}
