import { useNavigate } from 'react-router-dom'
import { Gamepad2, ArrowLeft, Sparkles } from 'lucide-react'

export default function Games() {
  const navigate = useNavigate()

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-28 md:pb-10">
      <div className="max-w-3xl mx-auto w-full">
        <div className="mb-6">
          <h1 className="font-display text-2xl md:text-3xl flex items-center gap-2">
            <Gamepad2 size={22} className="text-violet-300" />
            الألعاب
          </h1>
          <p className="text-[11px] text-white/35 mt-1">مساحة الألعاب في سهرة</p>
        </div>

        <div className="rounded-3xl panel p-8 md:p-12 text-center">
          <div className="w-20 h-20 rounded-3xl bg-violet-500/10 border border-violet-300/15 grid place-items-center mx-auto mb-5">
            <Gamepad2 size={36} className="text-violet-300" />
          </div>
          <div className="flex items-center justify-center gap-2 text-amber-200 mb-3">
            <Sparkles size={16} />
            <span className="text-xs font-bold">قريبًا في سهرة</span>
          </div>
          <h2 className="font-display text-xl md:text-2xl mb-2">استعد لألعاب جديدة</h2>
          <p className="text-xs leading-6 text-white/45 max-w-md mx-auto">
            أزلنا اللعبة القديمة من صفحة الألعاب. سنضيف ألعابًا جديدة هنا مع التحديثات القادمة.
          </p>
        </div>

        <button
          onClick={() => navigate('/')}
          className="press w-full mt-5 rounded-2xl glass px-4 py-3.5 flex items-center gap-3 text-sm font-bold"
        >
          <Gamepad2 size={16} className="text-violet-300" />
          <span className="flex-1 text-right">ارجع للغرف</span>
          <ArrowLeft size={15} className="text-white/30" />
        </button>
      </div>
    </div>
  )
}
