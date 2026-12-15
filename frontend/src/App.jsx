import { useEffect, useRef } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { HashRouter, Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Radio, Gamepad2, MessageSquare, Wallet, UserRound, ShieldCheck, Sparkles } from 'lucide-react'
import { AppDataProvider, useAuthUser, useSettings, useIsOwner } from './hooks/useApp'
import Landing from './pages/Landing'
import Home from './pages/Home'
import Room from './pages/Room'
import Games from './pages/Games'
import Messages from './pages/Messages'
import WalletPage from './pages/Wallet'
import Profile from './pages/Profile'
import OwnerPanel from './pages/OwnerPanel'
import Agency from './pages/Agency'
import Family from './pages/Family'
import Salary from './pages/Salary'

function RtlSetup() {
  useEffect(() => {
    const el = document.documentElement
    el.dir = 'rtl'
    el.lang = 'ar'
    return () => {
      el.dir = 'ltr'
      el.lang = 'en'
    }
  }, [])
  return null
}

const NAV = [
  { to: '/', label: 'الغرف', icon: Radio, end: true },
  { to: '/games', label: 'الألعاب', icon: Gamepad2 },
  { to: '/messages', label: 'الرسائل', icon: MessageSquare },
  { to: '/wallet', label: 'المحفظة', icon: Wallet },
  { to: '/profile', label: 'ملفي', icon: UserRound },
]

/* Every page owns its own scroller. If one is ever left mid-scroll when a tab is
   re-tapped, or a page is swapped out, reset them so a screen never opens at a
   stranger's scroll position. */
function resetScrolls() {
  try {
    const nodes = document.querySelectorAll('.overflow-y-auto')
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].scrollTop) nodes[i].scrollTop = 0
    }
    if (window.scrollY) window.scrollTo(0, 0)
  } catch (e) {
    /* ignore */
  }
}

function Shell() {
  const user = useAuthUser()
  const isOwner = useIsOwner()
  const { settings } = useSettings()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const lastPath = useRef(pathname)

  // Native Android hardware-back handling through Capacitor's App plugin.
  // Return exactly one React Router history entry; never let Android close the app
  // while the user is inside a nested page.
  useEffect(() => {
    let active = true
    let backListener
    CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (!active) return
      const index = window.history.state?.idx
      if (typeof index === 'number' && index > 0) {
        navigate(-1)
      } else if (pathname !== '/') {
        navigate('/', { replace: true })
      } else if (!canGoBack) {
        // At the app's root screen, leave the app's root route unchanged.
        // Do not call exitApp: the requested behavior is one-step in-app navigation.
      }
    }).then(listener => {
      if (active) backListener = listener
      else listener.remove()
    }).catch(() => {})
    return () => {
      active = false
      backListener?.remove()
    }
  }, [navigate, pathname])

  // full-screen pages own their whole viewport: no bottom bar, no sidebar chrome
  const isRoom = pathname.startsWith('/room')
  const isThread = /^\/messages\/.+/.test(pathname)
  const hideBottomBar = isRoom || isThread

  // a new screen always starts at its top
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      resetScrolls()
    }
  }, [pathname])

  return (
    <div className="h-full flex app-bg text-white overflow-hidden">
      <aside className="hidden md:flex md:w-64 shrink-0 flex-col border-l border-white/[0.06] bg-black/30 px-4 pb-6 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)]">
        <div className="flex items-center gap-3 px-2 pb-6">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-200 to-amber-600 grid place-items-center glow-gold">
            <Sparkles size={20} className="text-amber-900" />
          </div>
          <div className="min-w-0">
            <p className="font-logo text-xl leading-tight gold-text truncate">{settings.appName}</p>
            <p className="text-[10px] tracking-[0.28em] text-amber-200/50">VOICE LIVE</p>
          </div>
        </div>

        <nav className="flex flex-col gap-1.5">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={resetScrolls}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-bold transition ${
                  isActive
                    ? 'bg-violet-500/20 text-white ring-1 ring-violet-400/40'
                    : 'text-white/50 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
          {isOwner && (
            <NavLink
              to="/owner"
              onClick={resetScrolls}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-bold transition ${
                  isActive
                    ? 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/40'
                    : 'text-amber-200/60 hover:bg-amber-400/10 hover:text-amber-100'
                }`
              }
            >
              <ShieldCheck size={18} />
              تحكم المالك
            </NavLink>
          )}
        </nav>

        <div className="mt-auto rounded-2xl panel p-3.5">
          <p className="text-[10px] text-white/35">مسجّل الدخول</p>
          <p className="text-sm font-bold truncate">{user?.displayName || user?.email || 'مستخدم'}</p>
          <p className="text-[10px] text-emerald-300/80 mt-0.5">متصل الآن</p>
        </div>
      </aside>

      {/* every page owns its own bounded scroller, so no scroll position leaks between routes */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col relative">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/room/:id" element={<Room />} />
          <Route path="/games" element={<Games />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/messages/:channelId" element={<Messages />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/salary" element={<Salary />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/agency" element={<Agency />} />
          <Route path="/family" element={<Family />} />
          <Route path="/owner" element={<OwnerPanel />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </div>

      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/[0.07] bg-[#0c0818]/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom,0px)] ${
          hideBottomBar ? 'hidden' : 'block'
        }`}
        aria-label="التنقل الرئيسي"
      >
        <div className="flex items-stretch">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={resetScrolls}
              className={({ isActive }) =>
                `relative flex-1 flex flex-col items-center gap-1 py-2 min-h-[58px] justify-center transition active:scale-95 ${
                  isActive ? 'text-violet-200' : 'text-white/40'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`grid place-items-center w-10 h-7 rounded-xl transition ${
                      isActive ? 'bg-violet-500/25 ring-1 ring-violet-400/30' : ''
                    }`}
                  >
                    <Icon size={19} strokeWidth={isActive ? 2.4 : 1.9} />
                  </span>
                  <span className="text-[10px] font-bold">{label}</span>
                  {isActive && (
                    <span className="absolute top-0 w-8 h-[2.5px] rounded-full bg-gradient-to-l from-amber-300 to-violet-400" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

function Root() {
  const user = useAuthUser()
  return user ? <Shell /> : <Landing />
}

export default function App() {
  return (
    <AppDataProvider>
      <RtlSetup />
      <HashRouter>
        <Root />
      </HashRouter>
    </AppDataProvider>
  )
}
