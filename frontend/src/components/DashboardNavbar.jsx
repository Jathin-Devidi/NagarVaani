import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import NagarVaaniLogo from './NagarVaaniLogo'

export default function DashboardNavbar({ urgentCount = 0 }) {
  const { user, logout } = useAuth()
  const { lang, setLang, t } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  const navLinks = [
    { to: '/dashboard', label: t('navDashboard') },
    { to: '/report', label: t('navReport') },
    { to: '/my-complaints', label: t('navMyComplaints') },
    { to: '/dashboard?tab=Map+View', label: t('navCommunityMap') },
  ]

  if (user?.role === 'officer' || user?.role === 'admin') {
    navLinks.push({ to: '/officer', label: t('navOfficer') })
  }
  if (user?.role === 'admin') {
    navLinks.push({ to: '/admin', label: t('navAdmin') })
  }

  return (
    <header className="sticky top-0 z-30 border-b border-orange-200/70 bg-gradient-to-r from-[#fff5e9] via-[#fffaf3] to-[#fef7ec] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: Brand + Location Pill */}
        <div className="flex items-center gap-3">
          <Link to="/" className="text-left">
            <NagarVaaniLogo compact showTagline={false} />
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Hyderabad · Live
          </span>
        </div>

        {/* Center Nav */}
        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((item) => {
            const active = location.pathname === item.to.split('?')[0] && !item.to.includes('tab=')
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'bg-[#fdeee0] text-orange-700'
                    : 'text-stone-600 hover:bg-orange-50 hover:text-stone-900'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>

        {/* Right Controls: Language Switcher, Primary CTA, Notifications Popover, Profile Menu */}
        <div className="flex items-center gap-2">
          <select
            aria-label="Select language"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-xl border border-orange-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 focus:border-orange-500 focus:outline-none"
          >
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>

          {location.pathname !== '/report' && (
            <Link
              to="/report"
              className="rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-600"
            >
              {t('reportIssueBtn')}
            </Link>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o)
                setMenuOpen(false)
              }}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-orange-200 bg-white text-stone-700 transition hover:bg-orange-50"
              aria-label="Notifications"
            >
              <svg viewBox="0 0 20 20" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0 0 10 3Z" />
                <path d="M8.5 15.5a1.5 1.5 0 0 0 3 0" />
              </svg>
              {urgentCount > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                  {urgentCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-orange-100 bg-white p-3.5 text-xs shadow-xl">
                <div className="flex items-center justify-between border-b border-orange-100 pb-2">
                  <span className="font-extrabold text-stone-900">Notifications</span>
                  <span className="rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold text-orange-700">
                    {urgentCount} urgent
                  </span>
                </div>
                <p className="mt-2.5 text-stone-600">
                  {urgentCount > 0
                    ? `There are ${urgentCount} urgent or verification-pending alerts needing attention.`
                    : 'All urgent alerts are up to date.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false)
                    navigate('/dashboard?tab=Notifications')
                  }}
                  className="mt-3 w-full rounded-xl bg-orange-600 py-2 font-semibold text-white hover:bg-orange-700"
                >
                  Open Notification Center →
                </button>
              </div>
            )}
          </div>

          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((o) => !o)
                  setNotifOpen(false)
                }}
                className="flex items-center gap-2 rounded-xl border border-orange-200 bg-white py-1 pl-1.5 pr-2.5 text-xs font-semibold text-stone-800 transition hover:bg-orange-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-xs font-bold text-white">
                  {user.name?.[0]?.toUpperCase() || 'U'}
                </span>
                <span className="hidden sm:inline">{user.name}</span>
                <span className="text-stone-400">▾</span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-orange-100 bg-white p-3.5 text-xs shadow-xl">
                  <div className="flex items-center gap-2.5 border-b border-orange-100 pb-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-sm font-bold text-white">
                      {user.name?.[0]?.toUpperCase() || 'U'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-stone-900">{user.name}</p>
                      <p className="truncate text-[11px] text-stone-500">{user.email}</p>
                      <span className="mt-0.5 inline-block rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">
                        {user.role}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate('/dashboard?tab=Settings')
                      }}
                      className="block w-full rounded-lg px-2.5 py-2 text-left font-semibold text-stone-700 hover:bg-orange-50"
                    >
                      {t('settingsPrefs')}
                    </button>
                    <Link
                      to="/my-complaints"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-2.5 py-2 font-medium text-stone-700 hover:bg-orange-50"
                    >
                      {t('navMyComplaints')}
                    </Link>
                    <Link
                      to="/"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-2.5 py-2 font-medium text-stone-700 hover:bg-orange-50"
                    >
                      {t('publicHome')}
                    </Link>
                    <div className="border-t border-orange-100 pt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="block w-full rounded-lg px-2.5 py-2 text-left font-semibold text-red-600 hover:bg-red-50"
                      >
                        {t('signOut')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
