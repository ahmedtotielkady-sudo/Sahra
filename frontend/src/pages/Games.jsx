import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Gamepad2, RotateCcw, Trophy, Timer, MousePointerClick, ArrowLeft, Sparkles } from 'lucide-react'
import { useAuthUser, useMyProfile } from '../hooks/useApp'

const FACES = ['🌙', '🎧', '🎼', '👑', '🔥', '🌹', '⚽', '💎']

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function buildDeck() {
  return shuffle([...FACES, ...FACES]).map((face, i) => ({ id: i, face, open: false, done: false }))
}

const BEST_KEY = 'sawti_memory_best'
const WEEKLY_KEY = 'sahra_memory_weekly_v1'

const DAILY_KEY = 'sahra_daily_missions_v1'
const ACHIEVEMENTS_KEY = 'sahra_game_achievements_v1'

function readAchievements() {
  try {
    const value = JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch { return {} }
}

function localDayKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function readDailyState() {
  try {
    const value = JSON.parse(localStorage.getItem(DAILY_KEY) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch { return {} }
}

function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

function readWeeklyRows() {
  try {
    const value = JSON.parse(localStorage.getItem(WEEKLY_KEY) || '[]')
    return Array.isArray(value) ? value : []
  } catch { return [] }
}

export default function Games() {
  const navigate = useNavigate()
  const user = useAuthUser()
  const { profile } = useMyProfile()
  const playerId = user?.id || 'local-guest'
  const playerName = profile?.name || user?.displayName || 'لاعب'
  const currentWeek = weekKey()
  const [weeklyRows, setWeeklyRows] = useState(readWeeklyRows)
  const [dailyState, setDailyState] = useState(readDailyState)
  const [achievements, setAchievements] = useState(readAchievements)
  const todayKey = localDayKey()
  const today = dailyState[todayKey] || { checkIn: false, wins: 0, bestScore: 0 }
  const dailyPoints = (today.checkIn ? 10 : 0) + Math.min(2, today.wins) * 25
  const [deck, setDeck] = useState(buildDeck)
  const [picked, setPicked] = useState([])
  const [moves, setMoves] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem(BEST_KEY)) || 0
    } catch (e) {
      return 0
    }
  })
  const lock = useRef(false)
  const recordedWinRef = useRef(false)

  const won = deck.length > 0 && deck.every((c) => c.done)

  useEffect(() => {
    // Visiting the games page records one local daily check-in. It awards
    // cosmetic mission points only; it never changes wallet coins.
    setDailyState((current) => {
      const previous = current[todayKey] || { checkIn: false, wins: 0, bestScore: 0 }
      if (previous.checkIn) return current
      const next = { ...current, [todayKey]: { ...previous, checkIn: true } }
      try { localStorage.setItem(DAILY_KEY, JSON.stringify(next)) } catch { /* local storage may be full */ }
      return next
    })
  }, [todayKey])

  useEffect(() => {
    if (!running || won) return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [running, won])

  useEffect(() => {
    if (!won || recordedWinRef.current) return
    recordedWinRef.current = true
    setRunning(false)
    const score = Math.max(1, 600 - moves * 8 - seconds * 2)
    setAchievements((current) => {
      const wins = (Number(current.totalWins) || 0) + 1
      const bestScore = Math.max(Number(current.bestScore) || 0, score)
      const unlocked = { ...(current.unlocked || {}) }
      if (wins >= 1) unlocked.first_win = true
      if (wins >= 5) unlocked.five_wins = true
      if (wins >= 10) unlocked.ten_wins = true
      if (bestScore >= 500) unlocked.score_500 = true
      const next = { totalWins: wins, bestScore, unlocked }
      try { localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(next)) } catch { /* local storage may be full */ }
      return next
    })
    const existingRows = readWeeklyRows().filter(row => row.week === currentWeek)
    const previousBest = existingRows.find(row => row.playerId === playerId)
    const rows = existingRows.filter(row => row.playerId !== playerId)
    if (!previousBest || score > previousBest.score) {
      rows.push({ playerId, playerName, score, moves, seconds, week: currentWeek, updatedAt: Date.now() })
    } else {
      rows.push({ ...previousBest, playerName })
    }
    rows.sort((a, b) => b.score - a.score || a.moves - b.moves || a.seconds - b.seconds)
    const nextRows = rows.slice(0, 20)
    try { localStorage.setItem(WEEKLY_KEY, JSON.stringify(nextRows)) } catch { /* local storage may be full */ }
    setWeeklyRows(nextRows)
    setDailyState((current) => {
      const previous = current[todayKey] || { checkIn: true, wins: 0, bestScore: 0 }
      const next = {
        ...current,
        [todayKey]: {
          ...previous,
          checkIn: true,
          wins: Math.min(2, (Number(previous.wins) || 0) + 1),
          bestScore: Math.max(previous.bestScore || 0, score),
        },
      }
      try { localStorage.setItem(DAILY_KEY, JSON.stringify(next)) } catch { /* local storage may be full */ }
      return next
    })
    if (score > best) {
      setBest(score)
      try {
        localStorage.setItem(BEST_KEY, String(score))
      } catch (e) {
        /* ignore */
      }
    }
  }, [won, currentWeek, playerId, playerName, moves, seconds])

  function restart() {
    recordedWinRef.current = false
    setDeck(buildDeck())
    setPicked([])
    setMoves(0)
    setSeconds(0)
    setRunning(false)
    lock.current = false
  }

  function flip(card) {
    if (lock.current || card.open || card.done) return
    if (!running) setRunning(true)
    const next = deck.map((c) => (c.id === card.id ? { ...c, open: true } : c))
    const nowPicked = [...picked, card.id]
    setDeck(next)
    setPicked(nowPicked)

    if (nowPicked.length === 2) {
      setMoves((m) => m + 1)
      const [a, b] = nowPicked.map((id) => next.find((c) => c.id === id))
      if (a && b && a.face === b.face) {
        setDeck((d) => d.map((c) => (c.id === a.id || c.id === b.id ? { ...c, done: true, open: true } : c)))
        setPicked([])
      } else {
        lock.current = true
        setTimeout(() => {
          setDeck((d) => d.map((c) => (c.done ? c : { ...c, open: false })))
          setPicked([])
          lock.current = false
        }, 750)
      }
    }
  }

  const pairsFound = useMemo(() => deck.filter((c) => c.done).length / 2, [deck])

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-28 md:pb-10">
      <div className="max-w-3xl mx-auto w-full">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="font-display text-2xl md:text-3xl flex items-center gap-2">
              <Gamepad2 size={22} className="text-violet-300" />
              الألعاب
            </h1>
            <p className="text-[11px] text-white/35 mt-0.5">لعبة الذاكرة — اعثر على كل الأزواج بأقل حركات</p>
          </div>
          <button
            onClick={restart}
            className="press flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-2 text-[11px] font-bold"
          >
            <RotateCcw size={13} /> جولة جديدة
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="rounded-2xl panel px-3 py-2.5 text-center">
            <Timer size={14} className="mx-auto text-violet-300 mb-1" />
            <p className="font-display text-lg leading-none tabular-nums">
              {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
            </p>
            <p className="text-[9.5px] text-white/35 mt-1">الوقت</p>
          </div>
          <div className="rounded-2xl panel px-3 py-2.5 text-center">
            <MousePointerClick size={14} className="mx-auto text-emerald-300 mb-1" />
            <p className="font-display text-lg leading-none tabular-nums">{moves}</p>
            <p className="text-[9.5px] text-white/35 mt-1">حركات</p>
          </div>
          <div className="rounded-2xl panel px-3 py-2.5 text-center">
            <Trophy size={14} className="mx-auto text-amber-300 mb-1" />
            <p className="font-display text-lg leading-none tabular-nums">{best || '—'}</p>
            <p className="text-[9.5px] text-white/35 mt-1">أفضل نتيجة</p>
          </div>
        </div>

        <div className="relative rounded-3xl panel p-3 md:p-4">
          <div className="grid grid-cols-4 gap-2 md:gap-3">
            {deck.map((card) => {
              const faceUp = card.open || card.done
              return (
                <button
                  key={card.id}
                  onClick={() => flip(card)}
                  className={`press aspect-square rounded-2xl grid place-items-center text-2xl md:text-3xl transition-all duration-200 ${
                    faceUp
                      ? card.done
                        ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-100'
                        : 'bg-violet-500/20 border border-violet-400/45'
                      : 'bg-white/[0.05] border border-white/10 hover:bg-white/[0.09]'
                  }`}
                  aria-label="بطاقة"
                >
                  {faceUp ? card.face : <Sparkles size={16} className="text-white/15" />}
                </button>
              )
            })}
          </div>

          {won && (
            <div className="absolute inset-0 rounded-3xl bg-[#0a0613]/90 backdrop-blur-sm grid place-items-center p-6 text-center">
              <div className="animate-fade-up">
                <div className="text-4xl mb-2">🏆</div>
                <p className="font-display text-xl mb-1">أكملت اللعبة!</p>
                <p className="text-[11.5px] text-white/50 mb-4">
                  {moves} حركة · {seconds} ثانية · أفضل نتيجة {best}
                </p>
                <button onClick={restart} className="btn-primary px-5 py-2.5 text-sm flex items-center gap-2 mx-auto">
                  <RotateCcw size={15} /> العب مرة أخرى
                </button>
              </div>
            </div>
          )}
        </div>

        <section className="rounded-3xl panel p-4 mt-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 font-bold"><Sparkles size={17} className="text-amber-300" /> مهامك اليومية</div>
            <span className="text-[10px] text-amber-200 tabular-nums">{dailyPoints} نقطة تجميلية</span>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2.5">
              <span className="text-xs">تسجيل دخول الألعاب اليوم</span>
              <span className="text-[11px] text-emerald-300">{today.checkIn ? '✓ مكتملة · 10 نقاط' : 'لم تكتمل'}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2.5">
              <span className="text-xs">أكمل جولة ذاكرة</span>
              <span className="text-[11px] text-amber-200">{Math.min(2, today.wins || 0)}/2 · 25 نقطة لكل جولة</span>
            </div>
            <p className="text-[10px] text-white/35">تُحفظ المهام والنقاط على هذا الجهاز فقط. هذه نقاط إنجاز شكلية وليست عملات ولا يمكن سحبها أو تحويلها.</p>
          </div>
        </section>

        <section className="rounded-3xl panel p-4 mt-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 font-bold"><Trophy size={17} className="text-violet-300" /> إنجازاتك</div>
            <span className="text-[10px] text-white/40">{Object.values(achievements.unlocked || {}).filter(Boolean).length}/4 مفتوحة</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['first_win', '🏅', 'أول انتصار', 'أكمل أول جولة'],
              ['five_wins', '⭐', 'لاعب مثابر', 'أكمل 5 جولات'],
              ['ten_wins', '🏆', 'خبير الذاكرة', 'أكمل 10 جولات'],
              ['score_500', '💎', 'تركيز ذهبي', 'حقق 500 نقطة في جولة'],
            ].map(([id, icon, title, description]) => {
              const unlocked = Boolean(achievements.unlocked?.[id])
              return (
                <div key={id} className={`rounded-xl px-3 py-3 border ${unlocked ? 'bg-amber-400/10 border-amber-300/25' : 'bg-white/[0.035] border-white/[0.06] opacity-60'}`}>
                  <div className="flex items-center gap-2 mb-1"><span>{icon}</span><span className="text-xs font-bold">{title}</span></div>
                  <p className="text-[9px] text-white/40">{description}</p>
                  <p className={`text-[9px] mt-1 ${unlocked ? 'text-emerald-300' : 'text-white/30'}`}>{unlocked ? '✓ تم فتح الإنجاز' : 'غير مفتوح بعد'}</p>
                </div>
              )
            })}
          </div>
          <p className="text-[10px] text-white/35 mt-3">إجمالي الجولات المكتملة: {Number(achievements.totalWins) || 0} · أفضل نتيجة: {Number(achievements.bestScore) || 0}. الإنجازات محفوظة محليًا على هذا الجهاز.</p>
        </section>

        <section className="rounded-3xl panel p-4 mt-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 font-bold"><Trophy size={17} className="text-amber-300" /> ترتيب الذاكرة الأسبوعي</div>
            <span className="text-[9px] text-white/35">{currentWeek}</span>
          </div>
          <p className="text-[10px] text-white/40 mb-3">ترتيب محلي على هذا الجهاز فقط، وليس ترتيبًا مباشرًا بين جميع المستخدمين.</p>
          {weeklyRows.filter(row => row.week === currentWeek).length ? (
            <div className="space-y-2">
              {weeklyRows.filter(row => row.week === currentWeek).slice(0, 10).map((row, index) => (
                <div key={row.playerId} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${row.playerId === playerId ? 'bg-amber-400/10 border border-amber-300/20' : 'bg-white/[0.035]'}`}>
                  <span className="w-6 text-center text-xs font-bold text-amber-200">{index + 1}</span>
                  <span className="flex-1 text-xs font-semibold truncate">{row.playerName}{row.playerId === playerId ? ' (أنت)' : ''}</span>
                  <span className="text-xs tabular-nums text-amber-100">{row.score} نقطة</span>
                </div>
              ))}
            </div>
          ) : <p className="text-center text-xs text-white/35 py-4">ابدأ جولة لتظهر نتيجتك هنا.</p>}
        </section>

        <p className="text-center text-[10px] text-white/25 mt-4">
          {pairsFound}/{FACES.length} أزواج مكتشفة — النتيجة تُحفظ على هذا الجهاز
        </p>

        <button
          onClick={() => navigate('/')}
          className="press w-full mt-5 rounded-2xl glass px-4 py-3.5 flex items-center gap-3 text-sm font-bold"
        >
          <Gamepad2 size={16} className="text-violet-300" />
          <span className="flex-1 text-right">ارجع للغرف والعب مع الأصدقاء</span>
          <ArrowLeft size={15} className="text-white/30" />
        </button>
      </div>
    </div>
  )
}
