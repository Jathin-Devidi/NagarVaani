import { useRef, useState } from 'react'
import NagarVaaniLogo from './components/NagarVaaniLogo'

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
]

const CHARMINAR_FALLBACK =
  'https://commons.wikimedia.org/wiki/Special:FilePath/Charminar-Pride_of_Hyderabad.jpg?width=1280'

const GREEN_ROAD_FALLBACK =
  'https://commons.wikimedia.org/wiki/Special:FilePath/Outer_Ring_Road,_Hyderabad.jpg?width=1280'

const DRAINAGE_OVERFLOW_FALLBACK =
  'https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=900&q=80'

const TESTIMONIALS = [
  {
    quote: 'NagarVaani helped us get a pothole repaired within 2 days. Great initiative!',
    name: 'Rohit Sharma',
    city: 'Hyderabad',
    avatar: 'https://randomuser.me/api/portraits/men/32.jpg',
    initials: 'RS',
  },
  {
    quote: 'Super easy to report and track issues. Our locality feels safer now!',
    name: 'Priya Reddy',
    city: 'Secunderabad',
    avatar: 'https://randomuser.me/api/portraits/women/44.jpg',
    initials: 'PR',
  },
  {
    quote: 'A much needed platform for our city. Keep up the good work!',
    name: 'Arjun Verma',
    city: 'Hyderabad',
    avatar: 'https://randomuser.me/api/portraits/men/75.jpg',
    initials: 'AV',
  },
]

export default function LandingPage({
  user,
  voiceLang,
  onChangeLang,
  onStartReport,
  onOpenDashboard,
  onOpenAuth,
  onLogout,
}) {
  const [heroText, setHeroText] = useState('')
  const [heroCoords, setHeroCoords] = useState(null)
  const [photoName, setPhotoName] = useState('')
  const [locError, setLocError] = useState('')
  const fileRef = useRef(null)

  const captureLocation = () => {
    setLocError('')
    if (!navigator.geolocation) {
      setLocError('This browser cannot share location.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const coords = { lat: p.coords.latitude, lng: p.coords.longitude }
        setHeroCoords(coords)
        if (heroText.trim()) {
          onStartReport({ initialText: heroText.trim(), initialCoords: coords })
        }
      },
      () => setLocError('Could not get your location. You can describe the place instead.')
    )
  }

  const handleHeroSubmit = (e) => {
    e.preventDefault()
    onStartReport({ initialText: heroText.trim(), initialCoords: heroCoords })
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-b from-[#fdf8f2] via-[#fffaf3] to-[#fdf3e7] text-stone-900">
      {/* Ambient warm glassmorphism glow */}
      <div className="pointer-events-none fixed -left-24 top-40 h-80 w-80 rounded-full bg-orange-300/25 blur-3xl" />
      <div className="pointer-events-none fixed -right-24 top-[34rem] h-96 w-96 rounded-full bg-amber-300/25 blur-3xl" />

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-orange-100/80 bg-[#fffaf3]/80 shadow-xs backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-left"
          >
            <NagarVaaniLogo compact showTagline={false} />
          </button>

          <nav className="hidden items-center gap-8 text-sm font-medium text-stone-600 md:flex">
            <button type="button" onClick={() => onStartReport({})} className="hover:text-orange-600">
              Report Issue
            </button>
            <button type="button" onClick={onOpenDashboard} className="hover:text-orange-600">
              Track Status
            </button>
            <a href="#how-it-works" className="hover:text-orange-600">
              About
            </a>
            <a href="#community-say" className="hover:text-orange-600">
              Help
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-full border border-orange-200/80 bg-white/80 px-3 py-1.5 text-sm text-stone-700 shadow-xs backdrop-blur-md">
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-orange-600" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="10" cy="10" r="7.5" />
                <path d="M2.5 10h15M10 2.5a11 11 0 0 1 0 15M10 2.5a11 11 0 0 0 0 15" />
              </svg>
              <select
                aria-label="Select language"
                value={voiceLang}
                onChange={(e) => onChangeLang(e.target.value)}
                className="bg-transparent font-medium focus:outline-none"
              >
                {LANG_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            {user ? (
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700">
                  {user.name.split(' ')[0]}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-full border border-orange-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-orange-50"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-full bg-orange-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"
              >
                Login / Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-r from-[#fdf5eb] via-[#fff9f2] to-[#fbe7cf]">
        {/* Right-side Charminar background image */}
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-3/5 md:block">
          <img
            src="/charminar-hero.jpg"
            alt="Charminar Hyderabad"
            onError={(e) => {
              if (e.currentTarget.dataset.fallbackApplied) {
                e.currentTarget.style.display = 'none'
                return
              }
              e.currentTarget.dataset.fallbackApplied = 'true'
              e.currentTarget.src = CHARMINAR_FALLBACK
            }}
            className="h-full w-full object-cover object-center opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#fdf5eb] via-[#fdf5eb]/75 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#fffaf3] via-transparent to-transparent" />
        </div>

        <div className="relative mx-auto max-w-6xl px-6 py-14 md:py-20">
          <div className="max-w-xl space-y-6">
            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-stone-900 sm:text-5xl">
              A Cleaner, Safer,
              <br />
              Better City —{' '}
              <span className="relative inline-block text-orange-600">
                Together!
                <svg
                  viewBox="0 0 220 14"
                  className="absolute -bottom-2 left-0 w-full text-orange-500"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 10C55 3 145 2 217 8"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>

            <p className="text-base leading-relaxed text-stone-600 sm:text-lg">
              Report civic issues like potholes, garbage, water leaks and more. Let your voice build a better Nagar.
            </p>

            {/* Quick Report Bar */}
            <form
              onSubmit={handleHeroSubmit}
              className="overflow-hidden rounded-2xl border border-white/80 bg-white/75 shadow-[0_8px_32px_rgba(234,88,12,0.12)] backdrop-blur-xl"
            >
              <div className="flex flex-col gap-2 p-2 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-2.5 px-3">
                  <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-orange-600" fill="currentColor" aria-hidden="true">
                    <path fillRule="evenodd" d="M10 2a6 6 0 0 0-6 6c0 4.2 6 10 6 10s6-5.8 6-10a6 6 0 0 0-6-6Zm0 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" clipRule="evenodd" />
                  </svg>
                  <input
                    type="text"
                    value={heroText}
                    onChange={(e) => setHeroText(e.target.value)}
                    placeholder="Describe the issue in your area..."
                    className="w-full bg-transparent py-2 text-sm text-stone-800 placeholder:text-stone-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={captureLocation}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                    <path d="M17.5 2.5 2.5 9l6 2.5L11 17.5l6.5-15Z" />
                  </svg>
                  {heroCoords ? 'Location captured ✓' : 'Use my location'}
                </button>
              </div>

              <div className="border-t border-orange-100/70 bg-orange-50/40 px-4 py-2 text-center backdrop-blur-md">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) {
                      setPhotoName(file.name)
                      onStartReport({
                        initialText: heroText.trim() || `Photo attached: ${file.name}`,
                        initialCoords: heroCoords,
                      })
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-orange-600"
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4 text-stone-500" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M3 7a2 2 0 0 1 2-2h2l1.2-1.5h3.6L13 5h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
                    <circle cx="10" cy="10.5" r="2.5" />
                  </svg>
                  <span>{photoName ? `Attached: ${photoName}` : 'or upload a photo'}</span>
                </button>
              </div>
            </form>
            {locError && <p className="text-xs font-medium text-red-600">{locError}</p>}

            {/* 3 Hero Highlights */}
            <div className="grid grid-cols-3 divide-x divide-orange-200/80 pt-2 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 pr-3">
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-orange-600" fill="currentColor" aria-hidden="true">
                  <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />
                </svg>
                <span className="font-semibold text-stone-800">
                  Report
                  <span className="block text-xs font-normal text-stone-500">in Seconds</span>
                </span>
              </div>
              <div className="flex items-center gap-2.5 px-3">
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-orange-600" fill="currentColor" aria-hidden="true">
                  <rect x="4" y="13" width="3.5" height="7" rx="1" />
                  <rect x="10" y="9" width="3.5" height="11" rx="1" />
                  <rect x="16" y="4" width="3.5" height="16" rx="1" />
                </svg>
                <span className="font-semibold text-stone-800">
                  Track
                  <span className="block text-xs font-normal text-stone-500">in Real-Time</span>
                </span>
              </div>
              <div className="flex items-center gap-2.5 pl-3">
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-orange-600" fill="currentColor" aria-hidden="true">
                  <path d="M12 2 4 5.5v6c0 5 3.4 9.6 8 10.5 4.6-.9 8-5.5 8-10.5v-6L12 2Zm-1.1 13.2-3.2-3.2 1.4-1.4 1.8 1.8 4-4 1.4 1.4-5.4 5.4Z" />
                </svg>
                <span className="font-semibold text-stone-800">
                  See Action
                  <span className="block text-xs font-normal text-stone-500">in Your Area</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-16 px-6 py-12">
        {/* 3 Feature Cards */}
        <section className="grid gap-5 md:grid-cols-3">
          {[
            {
              title: 'Report Issues',
              desc: 'Flag civic problems in your area with ease.',
              action: () => onStartReport({}),
              icon: (
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-orange-600" fill="currentColor" aria-hidden="true">
                  <path d="M3 10v4h3l5 4V6L6 10H3Zm12.5 2c0-1.8-1-3.3-2.5-4v8c1.5-.7 2.5-2.2 2.5-4Zm2.5 0c0 3.2-1.8 5.9-4.5 7.1v2.1c3.8-1.3 6.5-4.9 6.5-9.2s-2.7-7.9-6.5-9.2v2.1c2.7 1.2 4.5 3.9 4.5 7.1Z" />
                </svg>
              ),
            },
            {
              title: 'Track Progress',
              desc: 'Know the status of your complaint in real-time.',
              action: onOpenDashboard,
              icon: (
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-orange-600" fill="currentColor" aria-hidden="true">
                  <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z" />
                </svg>
              ),
            },
            {
              title: 'Stronger Community',
              desc: 'Together for a cleaner and better city.',
              action: onOpenDashboard,
              icon: (
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-orange-600" fill="currentColor" aria-hidden="true">
                  <path d="M16 11c1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3 1.3 3 3 3Zm-8 0c1.7 0 3-1.3 3-3S9.7 5 8 5 5 6.3 5 8s1.3 3 3 3Zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5c0-2.3-4.7-3.5-7-3.5Zm8 0c-.3 0-.6 0-1 .1 1.2.8 2 2 2 3.4V19h6v-2.5c0-2.3-4.7-3.5-7-3.5Z" />
                </svg>
              ),
            },
          ].map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.action}
              className="group flex items-center gap-4 rounded-2xl border border-orange-100/90 bg-white/75 p-6 text-left shadow-[0_8px_28px_rgba(234,88,12,0.06)] backdrop-blur-xl transition hover:border-orange-300 hover:bg-white hover:shadow-md"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-orange-100 bg-orange-50/90 backdrop-blur-md">
                {card.icon}
              </span>
              <div className="flex-1">
                <h2 className="text-lg font-bold text-stone-900">{card.title}</h2>
                <p className="mt-1 text-sm text-stone-600">{card.desc}</p>
              </div>
              <span className="mt-auto text-orange-600 transition group-hover:translate-x-1">→</span>
            </button>
          ))}
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="grid items-center gap-10 md:grid-cols-12">
          <div className="space-y-7 md:col-span-7">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-orange-600">
                <span>HOW IT WORKS</span>
                <span className="h-0.5 w-8 bg-orange-400/50" />
              </div>
              <h2 className="mt-1.5 text-3xl font-extrabold text-stone-900">
                A Simple Process for a Better City
              </h2>
            </div>

            <div className="flex flex-col items-center justify-between gap-4 sm:flex-row sm:items-start">
              {/* Step 1 */}
              <div className="flex flex-1 flex-col items-center text-center">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-600 text-xs font-bold text-white">
                  1
                </span>
                <div className="mt-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-100 bg-orange-50/80 text-orange-600 shadow-sm backdrop-blur-md">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6" />
                    <path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z" />
                  </svg>
                </div>
                <h3 className="mt-3 font-bold text-stone-900">Report</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  Describe the issue or upload a photo.
                </p>
              </div>

              <span className="hidden pt-12 text-lg text-stone-400 sm:block" aria-hidden="true">→</span>

              {/* Step 2 */}
              <div className="flex flex-1 flex-col items-center text-center">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-600 text-xs font-bold text-white">
                  2
                </span>
                <div className="mt-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-100 bg-orange-50/80 text-orange-600 shadow-sm backdrop-blur-md">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                  </svg>
                </div>
                <h3 className="mt-3 font-bold text-stone-900">Track</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  Get real-time updates on your complaint.
                </p>
              </div>

              <span className="hidden pt-12 text-lg text-stone-400 sm:block" aria-hidden="true">→</span>

              {/* Step 3 */}
              <div className="flex flex-1 flex-col items-center text-center">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-600 text-xs font-bold text-white">
                  3
                </span>
                <div className="mt-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-600 text-white shadow-xs">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <h3 className="mt-3 font-bold text-stone-900">Resolved</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  See the issue resolved and your city improved.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 md:col-span-5">
            <div className="relative min-h-[16rem] overflow-hidden rounded-3xl border border-red-200 bg-gradient-to-br from-red-100 via-amber-50 to-stone-200 shadow-sm">
              <img
                src="/drainage-overflow.jpg"
                alt="Drainage overflow on urban street before civic action"
                onError={(e) => {
                  if (e.currentTarget.dataset.fallbackApplied) {
                    e.currentTarget.style.display = 'none'
                    return
                  }
                  e.currentTarget.dataset.fallbackApplied = 'true'
                  e.currentTarget.src = DRAINAGE_OVERFLOW_FALLBACK
                }}
                className="h-64 w-full object-cover"
              />
              <div className="absolute bottom-3 left-3 rounded-2xl border border-white/80 bg-white/90 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md backdrop-blur-xl">
                <span className="mr-1 text-red-600">⚠</span>
                Before: Drain Overflow
                <span className="block pl-4 text-[11px] font-normal text-stone-500">Reported by citizens</span>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-3xl border border-orange-100 bg-orange-50 shadow-sm">
              <img
                src="/hyderabad-green-road.jpg"
                alt="Clean and Green Hyderabad"
                onError={(e) => {
                  if (e.currentTarget.dataset.fallbackApplied) {
                    e.currentTarget.style.display = 'none'
                    return
                  }
                  e.currentTarget.dataset.fallbackApplied = 'true'
                  e.currentTarget.src = GREEN_ROAD_FALLBACK
                }}
                className="h-64 w-full object-cover"
              />
              <div className="absolute bottom-3 left-3 rounded-2xl border border-white/80 bg-white/90 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md backdrop-blur-xl">
                <span className="mr-1 text-emerald-600">🌿</span>
                After: Clean &amp; Green
                <span className="block pl-4 text-[11px] font-normal text-stone-500">Verified fixed</span>
              </div>
            </div>
          </div>
        </section>

        {/* Community Alert Banner */}
        <section className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-orange-200/80 bg-gradient-to-r from-[#fdeee0]/90 via-white/75 to-[#fbd9b8]/85 p-6 shadow-[0_8px_30px_rgba(234,88,12,0.08)] backdrop-blur-xl">
          <div className="relative z-10 flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/90 bg-white/85 text-orange-600 shadow-xs backdrop-blur-md">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
                <path d="M16 11c1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3 1.3 3 3 3Zm-8 0c1.7 0 3-1.3 3-3S9.7 5 8 5 5 6.3 5 8s1.3 3 3 3Zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5c0-2.3-4.7-3.5-7-3.5Zm8 0c-.3 0-.6 0-1 .1 1.2.8 2 2 2 3.4V19h6v-2.5c0-2.3-4.7-3.5-7-3.5Z" />
              </svg>
            </span>
            <div>
              <h3 className="text-lg font-bold text-stone-900">Community Alert</h3>
              <p className="text-sm text-stone-600">
                Garbage accumulation reported in Srinivasa Nagar, Ward 12 by multiple families
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDashboard}
            className="relative z-10 rounded-full border border-white/90 bg-white/85 px-5 py-2.5 text-sm font-semibold text-orange-700 shadow-xs backdrop-blur-md hover:bg-white"
          >
            View Details →
          </button>
        </section>

        {/* Testimonials */}
        <section id="community-say" className="space-y-6 text-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
              — WHAT CITIZENS SAY —
            </p>
            <h2 className="mt-1 text-3xl font-extrabold text-stone-900">
              Trusted by Our Community
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div
                key={t.name}
                className="flex flex-col justify-between rounded-2xl border border-orange-100/90 bg-white/75 p-6 text-left shadow-[0_8px_28px_rgba(234,88,12,0.06)] backdrop-blur-xl"
              >
                <p className="text-sm leading-relaxed text-stone-700">
                  <span className="mr-1 text-xl font-bold text-orange-500">“</span>
                  {t.quote}”
                </p>
                <div className="mt-5 flex items-center gap-3">
                  <img
                    src={t.avatar}
                    alt={t.name}
                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <div>
                    <p className="text-sm font-bold text-stone-900">{t.name}</p>
                    <p className="text-xs text-stone-500">{t.city}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-center gap-2 pt-1">
            <span className="h-2 w-2 rounded-full bg-orange-600" />
            <span className="h-2 w-2 rounded-full bg-orange-200" />
            <span className="h-2 w-2 rounded-full bg-orange-200" />
            <span className="h-2 w-2 rounded-full bg-orange-200" />
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-stone-900 text-stone-300">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:grid-cols-2 md:grid-cols-4">
          <div className="space-y-2">
            <NagarVaaniLogo compact dark />
            <p className="text-xs text-stone-400">Together for a Better City</p>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-semibold text-white">Quick Links</p>
            <ul className="space-y-1.5 text-xs text-stone-300">
              <li>
                <button type="button" onClick={() => onStartReport({})} className="hover:text-orange-400">
                  Report Issue
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenDashboard} className="hover:text-orange-400">
                  Track Status
                </button>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-orange-400">About</a>
              </li>
              <li>
                <a href="#community-say" className="hover:text-orange-400">Help</a>
              </li>
            </ul>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-semibold text-white">Languages</p>
            <ul className="space-y-1.5 text-xs text-stone-300">
              {LANG_OPTIONS.map((l) => (
                <li key={l.code}>
                  <button
                    type="button"
                    onClick={() => onChangeLang(l.code)}
                    className="hover:text-orange-400"
                  >
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-semibold text-white">Follow Us</p>
            <div className="flex gap-3 text-xs text-stone-300">
              <span className="rounded-full border border-stone-700 px-2.5 py-1">▶</span>
              <span className="rounded-full border border-stone-700 px-2.5 py-1">𝕏</span>
              <span className="rounded-full border border-stone-700 px-2.5 py-1">f</span>
              <span className="rounded-full border border-stone-700 px-2.5 py-1">◎</span>
            </div>
          </div>
        </div>

        <div className="border-t border-stone-800 px-6 py-4 text-xs text-stone-400">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span>© 2025 NagarVaani. All rights reserved.</span>
            <span>Built for a cleaner, safer and smarter city.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
