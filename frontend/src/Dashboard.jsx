import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import LiveSatelliteMap from './LiveSatelliteMap'
import DashboardPage from './dashboard/DashboardPage'
import { useAuth } from './context/AuthContext'
import { useLanguage } from './context/LanguageContext'
import NagarVaaniLogo from './components/NagarVaaniLogo'
import SettingsPanel from './components/SettingsPanel'
import NotificationsPanel from './components/NotificationsPanel'
import HelpSupportPanel from './components/HelpSupportPanel'
import WhatsAppPanel from './components/WhatsAppPanel'
import CaseDetailCard from './components/CaseDetailCard'
import { API_BASE as API } from './config'

const DOT_COLOR = {
  urgent: 'bg-red-600',
  high: 'bg-orange-500',
  medium: 'bg-amber-500',
  low: 'bg-emerald-600',
}

function Sparkline({ stroke = '#ea580c' }) {
  return (
    <svg viewBox="0 0 64 28" className="h-8 w-16 shrink-0" fill="none" aria-hidden="true">
      <path
        d="M2 24 L15 17 L27 20 L43 9 L62 4"
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M2 24 L15 17 L27 20 L43 9 L62 4 L62 27 L2 27 Z"
        fill={stroke}
        opacity="0.14"
      />
    </svg>
  )
}

export default function Dashboard({ onHome, reportContent, initialTab = 'Dashboard' }) {
  const { user, logout } = useAuth()
  const { lang, setLang, t } = useLanguage()
  const navigate = useNavigate()
  const [clusters, setClusters] = useState([])
  const [m, setM] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activeNav, setActiveNav] = useState(() => {
    const tab = new URLSearchParams(window.location.search).get('tab')
    return tab || initialTab
  })
  const [range, setRange] = useState('Last 30 Days')
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [headerSearch, setHeaderSearch] = useState('')
  const [mapSearchAddress, setMapSearchAddress] = useState('')
  const [geoStatus, setGeoStatus] = useState(null)
  const [emailStatus, setEmailStatus] = useState(null)

  // My Reports state
  const [myCases, setMyCases] = useState([])
  const [selectedMy, setSelectedMy] = useState(null)

  // Officer state
  const [officerCases, setOfficerCases] = useState([])
  const [officerNote, setOfficerNote] = useState('')
  const [officerMsg, setOfficerMsg] = useState('')

  // Admin state
  const [adminCases, setAdminCases] = useState([])
  const [adminUsers, setAdminUsers] = useState([])
  const [adminMsg, setAdminMsg] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [a, b, g, e] = await Promise.all([
        axios.get(`${API}/map/clusters`),
        axios.get(`${API}/metrics`),
        axios.get(`${API}/geo/status`).catch(() => ({ data: null })),
        axios.get(`${API}/email/status`).catch(() => ({ data: null })),
      ])
      setClusters(a.data)
      setM(b.data)
      setGeoStatus(g.data)
      setEmailStatus(e.data)
    } catch {
      setError('Could not load dashboard data. Is the back end running?')
    } finally {
      setLoading(false)
    }
  }

  const loadMyReports = async () => {
    try {
      const { data } = await axios.get(`${API}/cases/my`)
      setMyCases(data)
      if (data.length > 0) {
        openMyCase(data[0].id)
      } else {
        setSelectedMy(null)
      }
    } catch {
      setError('Could not load your complaints.')
    }
  }

  const loadOfficer = async () => {
    try {
      const { data } = await axios.get(`${API}/officer/cases`)
      setOfficerCases(data)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not load department complaints.')
    }
  }

  const loadAdmin = async () => {
    try {
      const [cRes, uRes] = await Promise.all([
        axios.get(`${API}/cases`),
        axios.get(`${API}/admin/users`),
      ])
      setAdminCases(cRes.data)
      setAdminUsers(uRes.data)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not load admin data.')
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    setError('')
    if (activeNav === 'My Reports') loadMyReports()
    if (activeNav === 'Officer') loadOfficer()
    if (activeNav === 'Admin') loadAdmin()
    if (activeNav === 'Dashboard' || activeNav === 'Analytics' || activeNav === 'Map View') load()
  }, [activeNav])

  const seed = async () => {
    setBusy(true)
    setError('')
    try {
      await axios.post(`${API}/dev/seed`)
      await load()
    } catch {
      setError('Could not load demo data.')
    } finally {
      setBusy(false)
    }
  }

  const wipe = async () => {
    setBusy(true)
    setError('')
    try {
      await axios.post(`${API}/dev/wipe`)
      await load()
    } catch {
      setError('Could not clear data.')
    } finally {
      setBusy(false)
    }
  }

  const openMyCase = async (id) => {
    try {
      const { data } = await axios.get(`${API}/cases/${id}`)
      setSelectedMy(data)
    } catch {
      setError('Could not load complaint timeline.')
    }
  }

  const updateOfficerCase = async (caseId, status) => {
    setOfficerMsg('')
    setError('')
    try {
      await axios.post(`${API}/officer/cases/${caseId}/update`, {
        status,
        message: officerNote.trim() || `Status updated to ${status} by ${user?.name || 'Officer'}.`,
      })
      setOfficerNote('')
      setOfficerMsg(`Updated case ${caseId} to ${status}.`)
      await loadOfficer()
      await load()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not update complaint.')
    }
  }

  const assignDept = async (caseId, department_en) => {
    setAdminMsg('')
    try {
      await axios.post(`${API}/admin/cases/${caseId}/assign`, { department_en })
      setAdminMsg(`Assigned ${caseId} to ${department_en}.`)
      await loadAdmin()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Assignment failed.')
    }
  }

  const updateRole = async (userId, role) => {
    setAdminMsg('')
    try {
      await axios.patch(`${API}/admin/users/${userId}/role`, { role })
      setAdminMsg(`Updated user ${userId} to ${role}.`)
      await loadAdmin()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Role update failed.')
    }
  }

  const runEscalations = async () => {
    setAdminMsg('')
    try {
      const { data } = await axios.post(`${API}/dev/fast-forward`, { days: 2 })
      setAdminMsg(`Escalation check ran (+2d). Actions taken: ${data.actions.length}.`)
      await loadAdmin()
      await load()
    } catch {
      setError('Could not run escalation check.')
    }
  }

  const totalReports = m?.reports ?? 0
  const escalatedPct = totalReports ? `${Math.round(((m?.escalated_reports ?? 0) / totalReports) * 1000) / 10}%` : '0%'
  const reopenedPct = totalReports ? `${Math.round(((m?.reopened_reports ?? 0) / totalReports) * 1000) / 10}%` : '0%'
  const resolvedPct = totalReports ? `${Math.round(((m?.fixed_confirmed ?? 0) / totalReports) * 1000) / 10}%` : '0%'

  const goHome = onHome || (() => navigate('/'))
  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  const navItems = [
    {
      id: 'Dashboard',
      label: t('navDashboard'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="currentColor">
          <path d="M10 2.5 2.5 9h2v8h4v-5h3v5h4V9h2L10 2.5Z" />
        </svg>
      ),
    },
    {
      id: 'Report',
      label: t('navReport'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 4v12M4 10h12" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'My Reports',
      label: t('navMyReports'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M5 2.5h7l3 3v12H5v-15Z" />
          <path d="M8 9h4M8 12h4" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'Map View',
      label: t('navMapView'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 17s5-4.8 5-9a5 5 0 1 0-10 0c0 4.2 5 9 5 9Z" />
          <circle cx="10" cy="8" r="1.5" />
        </svg>
      ),
    },
    {
      id: 'Analytics',
      label: t('navAnalytics'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M4 16V11M9 16V6M14 16V8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'Notifications',
      label: t('navNotifications'),
      badge: m?.urgent_open || 0,
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0 0 10 3Z" />
          <path d="M8.5 15.5a1.5 1.5 0 0 0 3 0" />
        </svg>
      ),
    },
    {
      id: 'WhatsApp',
      label: t('navWhatsApp'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 2.5a7.5 7.5 0 0 0-6.5 11.2L2.5 17.5l3.9-1A7.5 7.5 0 1 0 10 2.5Z" />
          <path d="M7.5 8.2c.3-.5.6-.5.9-.5h.4c.2 0 .4.2.5.4l.4 1c.1.2 0 .4-.1.6l-.3.3c.4.8 1 1.4 1.8 1.8l.3-.3c.2-.1.4-.2.6-.1l1 .4c.2.1.4.3.4.5v.4c0 .3 0 .6-.5.9-.5.3-1.4.4-2.8-.2-1.4-.6-2.5-1.7-3.1-3.1-.6-1.4-.5-2.3-.2-2.8Z" />
        </svg>
      ),
    },
    ...(user?.role === 'officer' || user?.role === 'admin'
      ? [
          {
            id: 'Officer',
            label: t('navOfficer'),
            icon: (
              <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M10 2.5 4 5v4.5c0 4 2.5 7 6 8 3.5-1 6-4 6-8V5l-6-2.5Z" />
              </svg>
            ),
          },
        ]
      : []),
    ...(user?.role === 'admin'
      ? [
          {
            id: 'Admin',
            label: t('navAdmin'),
            icon: (
              <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
                <circle cx="10" cy="10" r="2.5" />
                <path d="M10 3v2M10 15v2M3 10h2M15 10h2" strokeLinecap="round" />
              </svg>
            ),
          },
        ]
      : []),
    {
      id: 'Settings',
      label: t('navSettings'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="2.2" />
          <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'Help & Support',
      label: t('navHelp'),
      icon: (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="7.5" />
          <path d="M8 8a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.4M10 14h.01" strokeLinecap="round" />
        </svg>
      ),
    },
  ]

  const urgentClusters = clusters.filter((c) => c.severity === 'urgent' || c.status === 'fixed_claimed')

  return (
    <div className="flex min-h-screen bg-[#fdf8f2] text-stone-900">
      {/* Hover-Animated Collapsible Left Sidebar */}
      <aside className="group/sidebar hidden w-20 shrink-0 flex-col justify-between overflow-hidden border-r border-orange-100 bg-[#fffaf3] p-3.5 transition-all duration-300 ease-in-out hover:w-64 lg:flex">
        <div className="space-y-6">
          {/* Brand Logo -> Back to Home */}
          <button type="button" onClick={goHome} className="px-1 pt-1 text-left">
            <NagarVaaniLogo
              compact
              textClassName="whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100"
            />
          </button>

          {/* Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeNav === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  title={item.label}
                  className={`relative flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#fdeee0] font-semibold text-orange-700'
                      : 'text-stone-600 hover:bg-orange-50/70 hover:text-stone-900'
                  }`}
                >
                  <span className="flex items-center gap-3.5">
                    {item.icon}
                    <span className="whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100">
                      {item.label}
                    </span>
                  </span>
                  {item.badge > 0 && (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Bottom Promo Card (expands on hover) */}
        <div className="rounded-2xl border border-orange-100 bg-gradient-to-b from-[#fff7ec] to-[#fce7cf] p-3 text-center opacity-0 transition-all duration-300 group-hover/sidebar:p-4 group-hover/sidebar:opacity-100">
          <div className="mx-auto mb-3 flex h-16 w-full items-center justify-center rounded-xl bg-white/80">
            <svg viewBox="0 0 120 70" className="h-14 w-24" fill="none" aria-hidden="true">
              <circle cx="95" cy="18" r="10" fill="#fed7aa" />
              <rect x="38" y="30" width="44" height="30" rx="3" fill="#fdba74" />
              <circle cx="22" cy="48" r="14" fill="#16a34a" opacity="0.85" />
              <circle cx="96" cy="48" r="14" fill="#15803d" opacity="0.85" />
              <rect x="0" y="58" width="120" height="12" rx="4" fill="#e7e5e4" />
            </svg>
          </div>
          <p className="whitespace-nowrap text-xs font-semibold leading-snug text-stone-700">
            Cleaner, greener city
          </p>
          <button
            type="button"
            onClick={() => setActiveNav('Help & Support')}
            className="mt-3 w-full whitespace-nowrap rounded-xl bg-orange-600 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
          >
            Learn More →
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col">
        {/* Real-App Sticky Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-orange-200/70 bg-gradient-to-r from-[#fff5e9] via-[#fffaf3] to-[#fef7ec] px-4 backdrop-blur sm:px-6">
          {/* Left: Mobile Menu Trigger + Breadcrumb & View Title */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-200 bg-white text-stone-700 hover:bg-orange-50 lg:hidden"
            >
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />
              </svg>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-400">
                <button type="button" onClick={goHome} className="hover:text-orange-600">
                  {t('brand')}
                </button>
                <span>/</span>
                <span className="truncate font-semibold text-orange-600">
                  {navItems.find((n) => n.id === activeNav)?.label || activeNav}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-extrabold tracking-tight text-stone-900 sm:text-lg">
                  {activeNav === 'Dashboard'
                    ? t('headerDashboardTitle')
                    : navItems.find((n) => n.id === activeNav)?.label || activeNav}
                </h1>
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 md:inline-flex">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                  </span>
                  {t('headerLive')}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Quick Search / Command Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const raw = headerSearch.trim()
              const q = raw.toLowerCase()
              if (!q) return
              if (q === 'report' || q.includes('report an issue')) setActiveNav('Report')
              else if (q === 'map' || q === 'map view') setActiveNav('Map View')
              else if (q.includes('notif') || q.includes('alert')) setActiveNav('Notifications')
              else if (q.includes('setting')) setActiveNav('Settings')
              else if (q.includes('help')) setActiveNav('Help & Support')
              else if (q.includes('whatsapp')) setActiveNav('WhatsApp')
              else {
                setMapSearchAddress(raw)
                setActiveNav('Map View')
              }
              setHeaderSearch('')
            }}
            className="hidden max-w-md flex-1 md:block"
          >
            <div className="relative">
              <svg
                viewBox="0 0 20 20"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <circle cx="9" cy="9" r="5.5" />
                <path d="M13.5 13.5 17 17" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
                placeholder={t('headerSearchPlaceholder')}
                className="w-full rounded-xl border border-orange-200 bg-white py-1.5 pl-9 pr-3 text-xs text-stone-800 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none"
              />
            </div>
          </form>

          {/* Right: Global Language Switcher, Primary Action, Notifications Popover, Profile Menu */}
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

            {activeNav !== 'Report' ? (
              <button
                type="button"
                onClick={() => setActiveNav('Report')}
                className="rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-600"
              >
                {t('reportIssueBtn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveNav('Dashboard')}
                className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100"
              >
                {t('backToDashboard')}
              </button>
            )}

            {/* Notifications Bell Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o)
                  setProfileOpen(false)
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-orange-200 bg-white text-stone-700 transition hover:bg-orange-50"
                aria-label="Notifications"
              >
                <svg viewBox="0 0 20 20" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.7">
                  <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0 0 10 3Z" />
                  <path d="M8.5 15.5a1.5 1.5 0 0 0 3 0" />
                </svg>
                {(m?.urgent_open ?? 0) > 0 && (
                  <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                    {m.urgent_open}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-orange-100 bg-white p-3.5 text-xs shadow-xl">
                  <div className="flex items-center justify-between border-b border-orange-100 pb-2">
                    <span className="font-extrabold text-stone-900">Alerts</span>
                    <span className="rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold text-orange-700">
                      {urgentClusters.length} active
                    </span>
                  </div>
                  <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
                    {urgentClusters.slice(0, 3).map((c) => (
                      <button
                        key={c.cluster_id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false)
                          setActiveNav('Notifications')
                        }}
                        className="block w-full rounded-xl bg-[#fffaf3] p-2 text-left hover:bg-orange-50"
                      >
                        <p className="truncate font-bold text-stone-900">
                          {c.location_text || 'Reported spot'}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {c.issue_type.replaceAll('_', ' ')} · {c.severity}
                        </p>
                      </button>
                    ))}
                    {urgentClusters.length === 0 && (
                      <p className="py-2 text-stone-500">No urgent alerts right now.</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false)
                      setActiveNav('Notifications')
                    }}
                    className="mt-2.5 w-full rounded-xl bg-orange-600 py-2 font-semibold text-white hover:bg-orange-700"
                  >
                    Open Notification Center →
                  </button>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o)
                  setNotifOpen(false)
                }}
                className="flex items-center gap-2 rounded-xl border border-orange-200 bg-white py-1 pl-1.5 pr-2.5 text-xs font-semibold text-stone-800 transition hover:bg-orange-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-xs font-bold text-white">
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </span>
                <span className="hidden sm:inline">{user?.name || 'Account'}</span>
                <span className="text-stone-400">▾</span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-orange-100 bg-white p-3.5 text-xs shadow-xl">
                  <div className="flex items-center gap-2.5 border-b border-orange-100 pb-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-sm font-bold text-white">
                      {user?.name?.[0]?.toUpperCase() || 'U'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-stone-900">{user?.name}</p>
                      <p className="truncate text-[11px] text-stone-500">{user?.email}</p>
                      <span className="mt-0.5 inline-block rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">
                        {user?.role}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => { setActiveNav('Settings'); setProfileOpen(false) }}
                      className="block w-full rounded-lg px-2.5 py-2 text-left font-semibold text-stone-700 hover:bg-orange-50"
                    >
                      Settings &amp; Preferences
                    </button>
                    <button
                      type="button"
                      onClick={() => { setActiveNav('My Reports'); setProfileOpen(false) }}
                      className="block w-full rounded-lg px-2.5 py-2 text-left font-medium text-stone-700 hover:bg-orange-50"
                    >
                      My Reports
                    </button>
                    {(user?.role === 'officer' || user?.role === 'admin') && (
                      <button
                        type="button"
                        onClick={() => { setActiveNav('Officer'); setProfileOpen(false) }}
                        className="block w-full rounded-lg px-2.5 py-2 text-left font-medium text-stone-700 hover:bg-orange-50"
                      >
                        Officer Portal
                      </button>
                    )}
                    {user?.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => { setActiveNav('Admin'); setProfileOpen(false) }}
                        className="block w-full rounded-lg px-2.5 py-2 text-left font-medium text-stone-700 hover:bg-orange-50"
                      >
                        Admin Console
                      </button>
                    )}
                    <Link
                      to="/"
                      className="block rounded-lg px-2.5 py-2 font-medium text-stone-700 hover:bg-orange-50"
                    >
                      Public Home Page
                    </Link>
                    <div className="border-t border-orange-100 pt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="block w-full rounded-lg px-2.5 py-2 text-left font-semibold text-red-600 hover:bg-red-50"
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Slide-Over Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-stone-900/40 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-50 flex w-72 max-w-[85vw] flex-col justify-between bg-[#fffaf3] p-4 shadow-2xl">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-orange-100 pb-3">
                  <NagarVaaniLogo compact showTagline={false} />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-2 py-1 text-sm font-bold text-stone-500 hover:bg-orange-50"
                  >
                    ✕
                  </button>
                </div>
                <nav className="space-y-1">
                  {navItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.id)
                        setMobileMenuOpen(false)
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold ${
                        activeNav === item.id
                          ? 'bg-[#fdeee0] text-orange-700'
                          : 'text-stone-700 hover:bg-orange-50'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {item.badge > 0 && (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </nav>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-700"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {/* Mobile Quick Tab Switcher */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-orange-100 bg-white px-4 py-2 lg:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveNav(item.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                activeNav === item.id
                  ? 'bg-orange-600 text-white'
                  : 'border border-orange-200 text-stone-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl space-y-5 p-6">
          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {/* TAB: REPORT AN ISSUE (Embedded directly inside Dashboard) */}
          {activeNav === 'Report' && (
            <div>
              {reportContent || (
                <p className="text-sm text-stone-600">Report form is loading…</p>
              )}
            </div>
          )}

          {/* TAB: DASHBOARD OVERVIEW */}
          {activeNav === 'Dashboard' && (
            <div className="space-y-4">
              {emailStatus && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200/80 bg-white px-4 py-2.5 text-xs shadow-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        emailStatus.mode === 'live'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      DISPATCH: {emailStatus.mode?.toUpperCase()}
                    </span>
                    <span className="font-medium text-stone-600">
                      <strong>{emailStatus.verified_recipients}/{emailStatus.total_recipients}</strong> verified recipients · Boundaries:{' '}
                      <strong>{geoStatus?.boundaries?.boundary_version || 'ghmc-hyderabad-2026.1'}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div>
                      <span className="text-stone-400">Sent:</span>{' '}
                      <strong className="text-stone-800">{emailStatus.kpis?.sent_count ?? 0}</strong>
                    </div>
                    <div>
                      <span className="text-stone-400">Delivered:</span>{' '}
                      <strong className="text-emerald-600">
                        {emailStatus.kpis?.delivered_rate != null ? `${emailStatus.kpis.delivered_rate}%` : 'n/a'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-stone-400">Bounce:</span>{' '}
                      <strong className="text-stone-800">
                        {emailStatus.kpis?.bounce_rate != null ? `${emailStatus.kpis.bounce_rate}%` : '0%'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-stone-400">Dept Reply:</span>{' '}
                      <strong className="text-orange-600">
                        {emailStatus.kpis?.reply_rate != null ? `${emailStatus.kpis.reply_rate}%` : 'n/a'}
                      </strong>
                    </div>
                    {totalReports < 3 && (
                      <button
                        type="button"
                        onClick={seed}
                        disabled={busy}
                        className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        {busy ? 'Loading…' : 'Seed 15-Case Hyderabad Demo'}
                      </button>
                    )}
                  </div>
                </div>
              )}
              <DashboardPage onDataChanged={load} />
            </div>
          )}

          {/* TAB: MY REPORTS */}
          {activeNav === 'My Reports' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900">My Reports</h2>
                  <p className="text-xs text-stone-600">Complaints submitted from your account.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('Report')}
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  + Report New Issue
                </button>
              </div>

              {myCases.length === 0 ? (
                <div className="rounded-2xl border border-orange-100 bg-white p-6 text-sm text-stone-600">
                  No reports submitted from your account yet. Click <strong>+ Report New Issue</strong> to start.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2.5">
                    {myCases.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => openMyCase(c.id)}
                        className="flex w-full items-center justify-between rounded-2xl border border-orange-100 bg-white p-4 text-left hover:border-orange-300"
                      >
                        <div>
                          <p className="text-sm font-bold text-stone-900">
                            {c.id} · {c.issue_type.replaceAll('_', ' ')}
                          </p>
                          <p className="text-xs text-stone-500">{c.location_text || 'No location'}</p>
                        </div>
                        <div className="text-right">
                          <span className="block text-xs font-bold uppercase text-orange-600">{c.status}</span>
                          <span className="block text-xs text-stone-500">{c.severity}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                  {selectedMy && <CaseDetailCard caseObj={selectedMy} />}
                </div>
              )}
            </section>
          )}

          {/* TAB: MAP VIEW */}
          {activeNav === 'Map View' && (
            <section className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900">Full Neighborhood Satellite Map</h2>
                  <p className="text-xs text-stone-500">Search any address or click a cluster pin for details.</p>
                </div>
              </div>
              <LiveSatelliteMap
                clusters={clusters}
                address={mapSearchAddress}
                height={500}
                title="Live Cluster Satellite Map"
              />
            </section>
          )}

          {/* TAB: ANALYTICS */}
          {activeNav === 'Analytics' && m && (
            <section className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div className="rounded-2xl border border-orange-100 bg-white p-5">
                  <p className="text-xs text-stone-500">Total Reports</p>
                  <p className="mt-1 text-3xl font-extrabold">{m.total_cases}</p>
                </div>
                <div className="rounded-2xl border border-orange-100 bg-white p-5">
                  <p className="text-xs text-stone-500">Families Affected</p>
                  <p className="mt-1 text-3xl font-extrabold text-orange-600">{m.families_affected}</p>
                </div>
                <div className="rounded-2xl border border-orange-100 bg-white p-5">
                  <p className="text-xs text-stone-500">Reopen Rate</p>
                  <p className="mt-1 text-3xl font-extrabold text-amber-600">{m.reopen_rate}%</p>
                </div>
                <div className="rounded-2xl border border-orange-100 bg-white p-5">
                  <p className="text-xs text-stone-500">Avg Days to Resolve</p>
                  <p className="mt-1 text-3xl font-extrabold text-emerald-600">
                    {m.avg_time_to_resolve ?? '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-orange-100 bg-white p-5">
                <h3 className="text-sm font-bold text-stone-900">Reports by Language</h3>
                <div className="mt-3 flex flex-wrap gap-3">
                  {Object.entries(m.languages || {}).map(([k, v]) => (
                    <span key={k} className="rounded-full bg-[#fdeee0] px-4 py-1.5 text-xs font-bold text-orange-700">
                      {k.toUpperCase()}: {v}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* TAB: NOTIFICATIONS */}
          {activeNav === 'Notifications' && (
            <NotificationsPanel
              clusters={clusters}
              onInspect={() => setActiveNav('Report')}
            />
          )}

          {/* TAB: WHATSAPP AGENT */}
          {activeNav === 'WhatsApp' && (
            <WhatsAppPanel clusters={clusters} />
          )}

          {/* TAB: OFFICER PORTAL */}
          {activeNav === 'Officer' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900">Department Officer Portal</h2>
                  <p className="text-xs text-stone-600">
                    Department: <span className="font-semibold text-orange-600">{user?.department || 'All Departments'}</span>
                  </p>
                </div>
                <span className="rounded-full bg-[#fdeee0] px-4 py-1.5 text-xs font-bold text-orange-700">
                  {officerCases.length} assigned complaints
                </span>
              </div>

              <div className="rounded-2xl border border-orange-100 bg-white p-4">
                <input
                  type="text"
                  value={officerNote}
                  onChange={(e) => setOfficerNote(e.target.value)}
                  placeholder="Resolution / progress note (attached when updating a complaint)"
                  className="w-full rounded-xl border border-orange-200 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              {officerMsg && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
                  {officerMsg}
                </p>
              )}

              <div className="space-y-3">
                {officerCases.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-orange-100 bg-white p-5">
                    <div>
                      <p className="font-bold text-stone-900">{c.id} · {c.issue_type.replaceAll('_', ' ')}</p>
                      <p className="text-xs text-stone-500">{c.location_text || 'No location'} · {c.status} · {c.severity}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => updateOfficerCase(c.id, 'sent')} className="rounded-xl border border-orange-200 bg-[#fdeee0] px-3 py-1.5 text-xs font-semibold text-orange-700">
                        Mark In Progress
                      </button>
                      <button type="button" onClick={() => updateOfficerCase(c.id, 'escalated')} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
                        Escalate
                      </button>
                      <button type="button" onClick={() => updateOfficerCase(c.id, 'fixed_claimed')} className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white">
                        Mark Fixed
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB: ADMIN CONSOLE */}
          {activeNav === 'Admin' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900">Administrator Console</h2>
                  <p className="text-xs text-stone-600">Assign complaints, escalate SLAs, and manage user roles.</p>
                </div>
                <button type="button" onClick={runEscalations} className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700">
                  Run SLA Escalation (+2d)
                </button>
              </div>
              {adminMsg && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
                  {adminMsg}
                </p>
              )}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-2.5 rounded-2xl border border-orange-100 bg-white p-5 lg:col-span-7">
                  <h3 className="text-sm font-bold text-stone-900">All Complaints ({adminCases.length})</h3>
                  {adminCases.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-[#fffaf4] p-3 text-xs">
                      <div>
                        <p className="font-bold text-stone-900">{c.id} · {c.issue_type.replaceAll('_', ' ')}</p>
                        <p className="text-stone-500">{c.location_text || 'No location'} · {c.status}</p>
                      </div>
                      <select
                        defaultValue=""
                        onChange={(e) => e.target.value && assignDept(c.id, e.target.value)}
                        className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-xs font-medium"
                      >
                        <option value="" disabled>Assign dept…</option>
                        <option value="GHMC">GHMC</option>
                        <option value="HMWSSB">HMWSSB</option>
                        <option value="GHMC Roads">GHMC Roads</option>
                      </select>
                    </div>
                  ))}
                </div>
                <div className="space-y-2.5 rounded-2xl border border-orange-100 bg-white p-5 lg:col-span-5">
                  <h3 className="text-sm font-bold text-stone-900">Users ({adminUsers.length})</h3>
                  {adminUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-[#fffaf4] p-3 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-stone-900">{u.name}</p>
                        <p className="truncate text-stone-500">{u.email}</p>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) => updateRole(u.id, e.target.value)}
                        className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-xs font-semibold"
                      >
                        <option value="citizen">Citizen</option>
                        <option value="officer">Officer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* TAB: SETTINGS */}
          {activeNav === 'Settings' && (
            <SettingsPanel
              user={user}
              busy={busy}
              onSeed={seed}
              onWipe={wipe}
              onLogout={handleLogout}
            />
          )}

          {/* TAB: HELP & SUPPORT */}
          {activeNav === 'Help & Support' && (
            <HelpSupportPanel
              onGoHome={goHome}
              onStartReport={() => setActiveNav('Report')}
            />
          )}
        </main>
      </div>
    </div>
  )
}
