import { BadgeDollarSign, CalendarClock, Coins, Info, ShieldCheck } from 'lucide-react'

/**
 * Read-only payroll status. Financial actions intentionally stay unavailable
 * until the app's local identity is replaced by the server-authenticated session.
 */
export default function PayrollStatus() {
  return (
    <section className="rounded-3xl glass p-4 mb-4 border border-amber-300/20">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-2xl bg-amber-400/15 grid place-items-center">
          <BadgeDollarSign size={20} className="text-amber-300" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">الراتب والمستحقات</h2>
          <p className="text-[10px] text-white/40">متابعة رواتب المضيفين وأرباح الوكالات</p>
        </div>
        <span className="text-[10px] rounded-full px-2 py-1 bg-amber-400/10 text-amber-200 border border-amber-300/20">قيد الربط</span>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3">
          <p className="text-[10px] text-white/45 mb-1">الدولار</p>
          <p className="font-bold text-lg">1 USD = 1,800</p>
          <p className="text-[10px] text-white/35">عملة</p>
        </div>
        <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3">
          <p className="text-[10px] text-white/45 mb-1">التحويل للجنيه</p>
          <p className="font-bold text-lg">45 جنيه</p>
          <p className="text-[10px] text-white/35">لكل دولار</p>
        </div>
      </div>

      <div className="space-y-2 text-xs text-white/55">
        <p className="flex items-start gap-2"><CalendarClock size={14} className="text-violet-300 shrink-0 mt-0.5" /> سيتم عرض التارجت والأيام النشطة والراتب الشهري بعد ربط الحساب بالخادم.</p>
        <p className="flex items-start gap-2"><Coins size={14} className="text-amber-300 shrink-0 mt-0.5" /> طلب السحب وتحويل الراتب إلى عملات غير متاحين حاليًا.</p>
        <p className="flex items-start gap-2"><ShieldCheck size={14} className="text-emerald-300 shrink-0 mt-0.5" /> الصرف سيُعتمد من المالك فقط، مع تسجيل كل حركة لمنع التكرار.</p>
      </div>
      <div className="mt-3 rounded-xl bg-sky-400/[0.08] border border-sky-300/15 px-3 py-2 flex gap-2">
        <Info size={14} className="text-sky-300 shrink-0 mt-0.5" />
        <p className="text-[10px] text-sky-100/70 leading-relaxed">لن يتم احتساب راتب تقديري أو إضافة عملات محلية قبل تفعيل التوثيق وحسابات السيرفر.</p>
      </div>
    </section>
  )
}
