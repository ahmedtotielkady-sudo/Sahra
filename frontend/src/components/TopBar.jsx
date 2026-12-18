import { useNavigate } from 'react-router-dom'
import { Coins, Plus, MessageSquare, Settings, Crown, BadgeCheck } from 'lucide-react'
import { fmt, ROLE_LABEL, initialsOf } from '../hooks/useApp'

export default function TopBar({ user, profile, balance, role = 'user', badge = 0, compact = false }) {
  const navigate = useNavigate()
  const name = profile?.name || user?.displayName || 'مستخدم'
  const avatar = profile?.avatarUrl || user?.avatarUrl || ''

  return (
    <div className="flex items-center gap-2">
      <button onClick={() => navigate('/profile')} className="press flex items-center gap-2 min-w-0 flex-1">
        <span className="w-9 h-9 md:w-10 md:h-10 rounded-full overflow-hidden border border-white/15 bg-gradient-to-br from-violet-500 to-fuchsia-700 grid place-items-center text-sm font-bold shrink-0">
          {avatar ? (
            <img src={avatar} alt="" className="w-full h-full object-cover" />
          ) : (
            initialsOf(name)
          )}
        </span>
        <span className="min-w-0 text-right">
          <span className="flex items-center gap-1">
            <span className="text-[12.5px] font-bold truncate max-w-[64px] md:max-w-[110px]">{name}</span>
            {role === 'owner' && <Crown size={11} className="text-amber-300 shrink-0" />}
            {role === 'agent' && <BadgeCheck size={11} className="text-violet-300 shrink-0" />}
          </span>
          {!compact && (
            <span className="block text-[10px] text-white/35 leading-tight">{ROLE_LABEL[role]}</span>
          )}
        </span>
      </button>

      <button
        onClick={() => navigate('/wallet')}
        className="press flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 ps-1.5 pe-2 py-1 shrink-0"
      >
        <span className="w-5 h-5 rounded-full bg-gradient-to-br from-amber-200 to-amber-500 grid place-items-center shrink-0">
          <Coins size={11} className="text-amber-900" />
        </span>
        <span className="text-[12px] font-extrabold text-amber-100 tabular-nums">{fmt(balance)}</span>
      </button>

      <button
        onClick={() => navigate('/wallet')}
        className="press w-8 h-8 rounded-full bg-violet-500/90 grid place-items-center shrink-0 glow-violet"
        aria-label="شحن العملات"
      >
        <Plus size={15} strokeWidth={3} />
      </button>

      {!compact && (
        <>
          <button
            onClick={() => navigate('/messages')}
            className="press relative w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center shrink-0"
            aria-label="الرسائل"
          >
            <MessageSquare size={16} className="text-white/80" />
            {badge > 0 && (
              <span className="absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-[9px] font-bold grid place-items-center border border-[#0a0613]">
                {badge > 9 ? '9+' : badge}
              </span>
            )}
          </button>

          <button
            onClick={() => navigate('/profile')}
            className="press w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 grid place-items-center shrink-0"
            aria-label="الإعدادات"
          >
            <Settings size={16} className="text-white/80" />
          </button>
        </>
      )}
    </div>
  )
}
