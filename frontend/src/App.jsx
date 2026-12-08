import { useState, useEffect, useRef } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import axios from 'axios'
import Dashboard from './Dashboard'
import LiveSatelliteMap from './LiveSatelliteMap'
import AuthScreen from './AuthScreen'
import LandingPage from './LandingPage'
import OfficerDashboard from './OfficerDashboard'
import AdminDashboard from './AdminDashboard'
import MyComplaints from './MyComplaints'
import ProtectedRoute from './components/ProtectedRoute'
import DashboardNavbar from './components/DashboardNavbar'
import DictationBox from './dictation/DictationBox'
import EmailConsentSendCard from './components/EmailConsentSendCard'
import { useAuth, getHomeRouteForRole } from './context/AuthContext'
import { useLanguage } from './context/LanguageContext'
import { API_BASE as API } from './config'
const SPEECH = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' }
const LANGS = [
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'en', label: 'English' },
]
const ASK = {
  en: { q: 'Is the problem really fixed?', yes: 'Yes, it is fixed', no: 'No, it is still there' },
  te: { q: 'సమస్య నిజంగా పరిష్కారమైందా?', yes: 'అవును, పరిష్కారమైంది', no: 'లేదు, ఇంకా ఉంది' },
  hi: { q: 'क्या समस्या सच में ठीक हो गई है?', yes: 'हाँ, ठीक हो गई', no: 'नहीं, अभी भी है' },
}
const UI_I18N = {
  en: {
    title: 'Report a Civic Issue',
    subtitle: 'Tell us the problem in తెలుగు, हिन्दी or English.',
    send: 'Send',
    auto: 'Auto-Agent',
    speak: '🎤 Speak',
    location: 'Use my location',
    allCases: 'All cases',
  },
  te: {
    title: 'సమస్యను నివేదించండి',
    subtitle: 'తెలుగు, हिन्दी లేదా Englishలో సమస్యను చెప్పండి.',
    send: 'పంపండి',
    auto: 'ఆటో-ఏజెంట్',
    speak: '🎤 మాట్లాడండి',
    location: 'నా లొకేషన్ వాడండి',
    allCases: 'అన్ని కేసులు',
  },
  hi: {
    title: 'नागरिक समस्या दर्ज करें',
    subtitle: 'తెలుగు, हिन्दी या English में अपनी समस्या बताएं।',
    send: 'भेजें',
    auto: 'ऑटो-एजेंट',
    speak: '🎤 बोलें',
    location: 'मेरी लोकेशन लें',
    allCases: 'सभी मामले',
  },
}

export default function App() {
  const navigate = useNavigate()
  const { user, authReady, logout } = useAuth()
  const { lang: voiceLang, setLang: setVoiceLang, t } = useLanguage()
  const [chat, setChat] = useState([])
  const [draft, setDraft] = useState('')
  const [result, setResult] = useState(null)
  const [triage, setTriage] = useState(null)
  const [safety, setSafety] = useState(null)
  const [complaint, setComplaint] = useState(null)
  const [saved, setSaved] = useState(null)
  const [coords, setCoords] = useState(null)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const [cases, setCases] = useState([])
  const [selected, setSelected] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [trace, setTrace] = useState([])
  const [geoInfo, setGeoInfo] = useState(null)
  const [geoLoading, setGeoLoading] = useState(false)
  const recRef = useRef(null)
  const baseDraftRef = useRef('')

  const loadCases = async () => {
    const { data } = await axios.get(`${API}/cases`)
    setCases(data)
  }

  useEffect(() => {
    if (user) {
      loadCases().catch(() => {})
    }
  }, [user])

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  useEffect(() => {
    return () => {
      recRef.current?.stop()
      window.speechSynthesis?.cancel()
    }
  }, [])

  const speak = (text, lang) => {
    if (!('speechSynthesis' in window) || !text) return
    window.speechSynthesis.cancel()
    const targetLang = SPEECH[lang] || 'en-IN'
    const u = new SpeechSynthesisUtterance(text)
    u.lang = targetLang
    const voices = window.speechSynthesis.getVoices?.() || []
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith((lang || 'en').toLowerCase()))
    if (match) u.voice = match
    window.speechSynthesis.speak(u)
  }

  const toggleMic = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      setError('Voice input works in Chrome or Edge. You can type instead.')
      return
    }
    if (listening) {
      recRef.current?.stop()
      setListening(false)
      return
    }
    window.speechSynthesis?.cancel()
    setError('')
    baseDraftRef.current = draft.trim()
    const rec = new SR()
    rec.lang = SPEECH[voiceLang] || 'en-IN'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      const spoken = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim()
      const prefix = baseDraftRef.current
      setDraft(prefix ? `${prefix} ${spoken}` : spoken)
    }
    rec.onend = () => setListening(false)
    rec.onerror = (e) => {
      setListening(false)
      const code = e?.error
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setError('Microphone permission denied. Please allow mic access in your browser.')
      } else if (code === 'no-speech') {
        setError('No speech detected. Try speaking closer to the mic, or type.')
      } else if (code === 'network') {
        setError('Speech recognition needs an internet connection in Chrome/Edge.')
      } else {
        setError('Could not hear you. Try again, or type.')
      }
    }
    try {
      recRef.current = rec
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
      setError('Could not start the microphone. Please check browser permissions.')
    }
  }

  const resolveLocation = async (lat, lng, issueType = null) => {
    setGeoLoading(true)
    try {
      const { data } = await axios.post(`${API}/geo/resolve`, {
        lat,
        lng,
        issue_type: issueType,
      })
      setGeoInfo(data)
    } catch {
      setGeoInfo(null)
    } finally {
      setGeoLoading(false)
    }
  }

  const useMyLocation = () => {
    if (!navigator.geolocation) { setError('This browser cannot share location.'); return }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pt = { lat: p.coords.latitude, lng: p.coords.longitude }
        setCoords(pt)
        resolveLocation(pt.lat, pt.lng, result?.issue_type || null)
      },
      () => setError('Could not get your location. Describe the place in words instead.')
    )
  }

  const analyse = async (data, joined) => {
    const issue = data.issue_type || 'other'
    setTrace(['Understood'])
    const t = await axios.post(`${API}/cases/triage`, {
      issue_type: issue,
      duration_days: data.duration_days,
      water_in_homes: data.water_in_homes,
      vulnerable: Boolean(data.vulnerable && (!Array.isArray(data.vulnerable) || data.vulnerable.length > 0)),
      emergency: data.emergency === true,
    })
    setTriage(t.data)
    setTrace(['Understood', 'Routed'])
    const s = await axios.post(`${API}/cases/safety`, {
      language: data.language,
      issue_type: issue,
      water_in_homes: data.water_in_homes,
      emergency: data.emergency === true,
      text: joined,
    })
    setSafety(s.data)
    setTrace(['Understood', 'Routed', 'Safety'])
    speak(s.data.messages.join(' '), data.language)
  }

  const submit = async () => {
    const text = draft.trim()
    if (!text || loading) return
    const chat2 = [...chat, { who: 'you', text }]
    setChat(chat2)
    setDraft('')
    setLoading(true)
    setError('')
    const userTexts = chat2.filter((m) => m.who === 'you').map((m) => m.text)
    const joined = userTexts.join('\n')
    try {
      const { data } = await axios.post(`${API}/cases/intake`, { text: joined })
      setResult(data)
      setChat([...chat2, { who: 'agent', text: data.reply }])
      speak(data.reply, data.language)
      const ready = (data.issue_type && data.location_text) || userTexts.length >= 3
      if (ready) await analyse(data, joined)
    } catch (e) {
      setError('Could not reach the server. Is the back end running?')
    } finally {
      setLoading(false)
    }
  }

  const sendComplaint = async () => {
    setSending(true)
    setError('')
    const joined = chat.filter((m) => m.who === 'you').map((m) => m.text).join(' | ')
    try {
      const { data } = await axios.post(`${API}/cases/complaint`, {
        original_text: joined,
        language: result.language,
        issue_type: result.issue_type || 'other',
        location_text: result.location_text,
        duration_days: result.duration_days,
        water_in_homes: result.water_in_homes,
        vulnerable: result.vulnerable || [],
        severity: triage.severity,
        department: triage.department.en,
        affected_count: 1,
      })
      setComplaint(data)
      const savedRes = await axios.post(`${API}/cases`, {
        original_text: joined,
        language: result.language,
        issue_type: result.issue_type || 'other',
        location_text: result.location_text,
        duration_days: result.duration_days,
        water_in_homes: result.water_in_homes,
        vulnerable: result.vulnerable || [],
        severity: triage.severity,
        department_en: triage.department.en,
        reference: data.reference,
        complaint_sent: data.sent,
        emergency: safety ? safety.emergency : false,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
      })
      setSaved(savedRes.data)
      setTrace(['Understood', 'Routed', 'Safety', 'Complaint sent'])
      loadCases()
    } catch (e) {
      setError('Could not send the complaint.')
    } finally {
      setSending(false)
    }
  }

  const reset = () => {
    window.speechSynthesis?.cancel()
    setChat([]); setDraft(''); setResult(null); setTriage(null); setSafety(null)
    setComplaint(null); setSaved(null); setError(''); setTrace([])
  }

  const runAutoAgent = async () => {
    const text = draft.trim()
    if (!text || loading) return
    setLoading(true)
    setError('')
    try {
      const { data } = await axios.post(`${API}/cases/auto`, {
        text,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
      })
      setChat((prev) => [...prev, { who: 'you', text }, { who: 'agent', text: data.reply }])
      setDraft('')
      setResult(data.intake)
      speak(data.reply, data.intake?.language || voiceLang)
      if (data.triage) setTriage(data.triage)
      if (data.safety) setSafety(data.safety)
      if (data.complaint) setComplaint(data.complaint)
      if (data.case_id) {
        setSaved({ id: data.case_id, ...(data.cluster || {}) })
        setTrace(['Understood', 'Routed', 'Safety', 'Complaint sent'])
        loadCases()
      }
    } catch {
      setError('Auto-agent could not reach the server.')
    } finally {
      setLoading(false)
    }
  }

  const openCase = async (id) => {
    try {
      setError('')
      const { data } = await axios.get(`${API}/cases/${id}`)
      setSelected(data)
    } catch {
      setError('Could not load case details.')
    }
  }
  const refresh = async () => {
    await loadCases()
    if (selected) await openCase(selected.id)
  }
  const markFixed = async () => {
    try {
      setError('')
      await axios.post(`${API}/cases/${selected.id}/mark-fixed`)
      await refresh()
    } catch {
      setError('Could not mark the case as fixed.')
    }
  }
  const verify = async (fixed) => {
    try {
      setError('')
      await axios.post(`${API}/cases/${selected.id}/verify`, { fixed })
      await refresh()
    } catch {
      setError('Could not submit verification.')
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdf8f2] text-stone-600">
        Loading NagarVaani…
      </div>
    )
  }

  const ask = selected ? ASK[selected.data.language] || ASK.en : ASK.en
  const ui = UI_I18N[voiceLang] || UI_I18N.en
  const filteredCases = statusFilter === 'all' ? cases : cases.filter((c) => c.status === statusFilter)

  const reportBody = (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
              {t('reportTitle')}
            </h1>
            <p className="text-sm text-stone-600">{t('reportSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setVoiceLang(l.code)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  voiceLang === l.code
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'border border-orange-200 bg-[#fffaf3] text-stone-700 hover:bg-orange-50'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </header>

        {trace.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-orange-200 bg-[#fdeee0] px-4 py-3 text-xs font-semibold text-orange-700">
            {trace.map((step, idx) => (
              <span key={step} className="flex items-center gap-1.5">
                {idx > 0 && <span className="text-stone-400">→</span>}
                <span className="rounded-full bg-white px-3 py-1 shadow-xs">✓ {step}</span>
              </span>
            ))}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Unified Voice & Text Report Box */}
          <div className="space-y-5 lg:col-span-7">
            <DictationBox
              coords={coords}
              initialText={draft}
              onUseLocation={useMyLocation}
              onCaseCreated={(res) => {
                setSaved(res)
                loadCases().catch(() => {})
              }}
            />

            {triage && (
              <section className="space-y-2.5 rounded-2xl border border-orange-200 bg-[#fdeee0] p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-orange-700">
                    Routed Department
                  </p>
                  <span className="rounded-full bg-white px-3 py-0.5 text-xs font-bold uppercase text-orange-700 shadow-xs">
                    {triage.severity}
                  </span>
                </div>
                <p className="text-lg font-bold text-stone-900">
                  {triage.department[result.language] || triage.department.en}
                </p>
                <ul className="list-disc pl-5 text-sm text-stone-700">
                  {triage.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                {triage.context_reasons?.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-orange-200 bg-white p-3 text-xs">
                    <p className="font-bold text-orange-700">Location &amp; weather context:</p>
                    {triage.context_reasons.map((cr, idx) => (
                      <p key={idx} className="text-stone-700">
                        • {cr[result.language] || cr.en}{' '}
                        <span className="text-stone-400">({cr.source})</span>
                      </p>
                    ))}
                  </div>
                )}
                <p className="text-xs font-medium text-stone-600">
                  Escalation path: {triage.escalation_path.join(' → ')}
                </p>
              </section>
            )}

            {safety && (
              <section
                className={`space-y-3 rounded-2xl border p-5 shadow-xs ${
                  safety.emergency
                    ? 'border-red-300 bg-red-50'
                    : 'border-amber-200 bg-amber-50'
                }`}
              >
                {safety.emergency && (
                  <a
                    href="tel:112"
                    className="block rounded-full bg-red-600 px-6 py-3 text-center text-base font-bold text-white shadow-xs hover:bg-red-700"
                  >
                    {safety.emergency_action?.label || 'Call 112 (Emergency)'}
                  </a>
                )}
                {safety.messages.map((m) => (
                  <p key={m} className="text-sm font-medium text-stone-800 sm:text-base">
                    {m}
                  </p>
                ))}
                <p className="text-xs text-stone-500">{safety.disclaimer}</p>
              </section>
            )}

            {triage && !complaint && (
              <button
                type="button"
                className="w-full rounded-2xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                onClick={sendComplaint}
                disabled={sending}
              >
                {sending ? 'Writing and dispatching…' : 'Send complaint to the department'}
              </button>
            )}

            {complaint && (
              <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Complaint {complaint.sent ? 'dispatched' : 'drafted'}
                  </p>
                  {complaint.dry_run && (
                    <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-800">
                      Dry Run
                    </span>
                  )}
                </div>
                <p className="text-lg font-bold text-stone-900">Reference: {complaint.reference}</p>
                {complaint.error && <p className="text-sm text-red-600">{complaint.error}</p>}
                <p className="text-sm font-semibold text-stone-800">{complaint.subject}</p>
                <pre className="whitespace-pre-wrap rounded-xl border border-emerald-100 bg-white p-3 text-xs text-stone-700">
                  {complaint.body}
                </pre>
                {complaint.dispatch_results?.length > 0 && (
                  <div className="space-y-2 border-t border-emerald-200 pt-3 text-xs">
                    <p className="font-bold uppercase tracking-wide text-emerald-800">
                      Dispatch channels
                    </p>
                    {complaint.dispatch_results.map((dr) => (
                      <div key={dr.channel} className="rounded-xl border border-emerald-200 bg-white p-3">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="uppercase">{dr.channel}</span>
                          <span className={dr.ok ? 'text-emerald-700' : 'text-red-600'}>
                            {dr.dry_run ? 'Dry Run' : dr.ok ? 'Sent' : 'Failed'}
                          </span>
                        </div>
                        <p className="text-stone-600">{dr.detail}</p>
                        {dr.package && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {dr.package.tel_href && (
                              <a
                                href={dr.package.tel_href}
                                className="rounded-full bg-orange-600 px-3 py-1 font-semibold text-white"
                              >
                                Call {dr.package.phone}
                              </a>
                            )}
                            <a
                              href={dr.package.maps_url}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1 font-semibold text-stone-700 hover:bg-orange-50"
                            >
                              Open Maps
                            </a>
                            <button
                              type="button"
                              onClick={() => navigator.clipboard?.writeText(dr.package.complaint_en)}
                              className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1 font-semibold text-stone-700 hover:bg-orange-50"
                            >
                              Copy complaint
                            </button>
                            <button
                              type="button"
                              onClick={() => navigator.clipboard?.writeText(dr.package.tweet_text)}
                              className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1 font-semibold text-stone-700 hover:bg-orange-50"
                            >
                              Copy tweet
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {saved && (
              <div className="space-y-4">
                <section className="space-y-1 rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
                  <p className="text-sm font-semibold text-stone-800">Case saved: {saved.id}</p>
                  {saved.affected_count > 1 && (
                    <p className="text-base font-bold text-orange-600">
                      {saved.affected_count} families have reported this spot.
                      {saved.priority_raised ? ' Priority raised.' : ''}
                    </p>
                  )}
                </section>
                <EmailConsentSendCard caseId={saved.id} />
              </div>
            )}
          </div>

          {/* Right Column: Live Satellite Map, Location Check, Time Machine, Cases & Timeline */}
          <div className="space-y-5 lg:col-span-5">
            <LiveSatelliteMap
              address={result?.location_text || ''}
              coords={coords}
              onSelectLocation={(loc) => {
                setCoords({ lat: loc.lat, lng: loc.lng })
                resolveLocation(loc.lat, loc.lng, result?.issue_type || null)
              }}
              height={250}
              title="Live Satellite View"
            />

            {(geoLoading || geoInfo) && (
              <section className="space-y-2 rounded-2xl border border-orange-100 bg-white p-4 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold uppercase tracking-wide text-orange-700">Location check</p>
                  {geoInfo?.boundary?.boundary_version && (
                    <span className="text-[11px] text-stone-400">
                      Boundary: {geoInfo.boundary.boundary_version}
                    </span>
                  )}
                </div>
                {geoLoading ? (
                  <p className="text-stone-500">Checking ward, rainfall &amp; flood risk…</p>
                ) : geoInfo ? (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-stone-900">
                      {geoInfo.boundary.ward_name
                        ? `Ward ${geoInfo.boundary.ward_id || ''} · ${geoInfo.boundary.ward_name} (${geoInfo.boundary.zone || ''})`
                        : 'Outside known municipal ward boundary'}
                    </p>
                    {geoInfo.context?.address && (
                      <p className="text-stone-600">{geoInfo.context.address}</p>
                    )}
                    {geoInfo.boundary.authority_id === 'unknown' &&
                      geoInfo.jurisdiction?.authority_guidance && (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                          {geoInfo.jurisdiction.authority_guidance}
                        </p>
                      )}
                    <div className="flex flex-wrap gap-2">
                      {geoInfo.context?.weather ? (
                        <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 font-semibold text-orange-700">
                          Live · Rain next 24h: {geoInfo.context.weather.rain_next_24h_mm} mm ({geoInfo.context.weather.source})
                        </span>
                      ) : (
                        <span className="rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 text-stone-500">
                          Rain data unavailable
                        </span>
                      )}
                      {geoInfo.context?.flood_point ? (
                        <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 font-semibold text-orange-700">
                          Reference data · Near flood point: {geoInfo.context.flood_point.name} ({geoInfo.context.flood_point.distance_m}m)
                        </span>
                      ) : (
                        <span className="rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 text-stone-500">
                          {geoInfo.context?.sources?.flood_layer === 'ok'
                            ? 'Reference data · Not near known flood point'
                            : 'Flood layer unavailable'}
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
              </section>
            )}

            <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                  {t('allCases')} ({filteredCases.length})
                </p>
                <select
                  aria-label="Filter cases by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-orange-200 bg-[#fffaf3] px-2.5 py-1 text-xs font-semibold text-stone-700"
                >
                  <option value="all">All</option>
                  <option value="open">Open</option>
                  <option value="sent">Sent</option>
                  <option value="escalated">Escalated</option>
                  <option value="fixed_claimed">Fixed Claimed</option>
                  <option value="reopened">Reopened</option>
                  <option value="verified">Verified</option>
                </select>
              </div>
              {filteredCases.length === 0 && (
                <p className="text-xs text-stone-500">No cases match this filter.</p>
              )}
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {filteredCases.map((c) => {
                  const sevPill = {
                    urgent: 'bg-red-100 text-red-700 border-red-200',
                    high: 'bg-orange-100 text-orange-700 border-orange-200',
                    medium: 'bg-amber-100 text-amber-800 border-amber-200',
                    low: 'bg-slate-100 text-slate-700 border-slate-200',
                  }[c.severity] || 'bg-amber-100 text-amber-800 border-amber-200'
                  const titleIssue = (c.issue_type || 'other')
                    .replaceAll('_', ' ')
                    .replace(/\b\w/g, (ch) => ch.toUpperCase())
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openCase(c.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-orange-100 bg-[#fffaf3] px-3.5 py-2.5 text-left text-xs transition hover:border-orange-300 hover:bg-orange-50"
                    >
                      <div className="min-w-0">
                        <span className="block truncate font-bold text-stone-900">
                          {titleIssue} · <span className="font-mono text-orange-700">{c.id}</span>
                        </span>
                        <span className="block truncate text-stone-500">
                          {c.location_text ?? 'Hyderabad'}
                          {c.ward_name ? ` · ${c.ward_name}` : ''}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">
                          {c.status.replaceAll('_', ' ')}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${sevPill}`}>
                          {c.severity}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>

            {selected && (
              <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                  Timeline · {selected.id} · {selected.status}
                </p>
                <ol className="space-y-2 border-l-2 border-orange-200 pl-4">
                  {selected.events.map((e, i) => (
                    <li key={i} className="text-xs text-stone-700">
                      <span className="block text-[11px] text-stone-400">
                        {e.ts.replace('T', ' ')}
                      </span>
                      {e.message}
                    </li>
                  ))}
                </ol>
                {selected.status === 'fixed_claimed' && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <p className="text-sm font-semibold text-stone-900">{ask.q}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        onClick={() => verify(true)}
                      >
                        {ask.yes}
                      </button>
                      <button
                        type="button"
                        className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        onClick={() => verify(false)}
                      >
                        {ask.no}
                      </button>
                    </div>
                  </div>
                )}
                {['open', 'sent', 'escalated', 'reopened'].includes(selected.status) && (
                  <button
                    type="button"
                    className="rounded-full border border-orange-600 px-3.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-50"
                    onClick={markFixed}
                  >
                    Demo: department says "fixed"
                  </button>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
  )

  const reportScreen = (
    <div className="min-h-screen bg-[#fdf8f2] text-stone-900">
      <DashboardNavbar />
      <div className="mx-auto max-w-6xl p-6">{reportBody}</div>
    </div>
  )

  return (
    <Routes>
      <Route
        path="/"
        element={
          <LandingPage
            user={user}
            voiceLang={voiceLang}
            onChangeLang={setVoiceLang}
            onStartReport={({ initialText, initialCoords } = {}) => {
              if (initialText) setDraft(initialText)
              if (initialCoords) setCoords(initialCoords)
              if (user) {
                navigate('/report')
              } else {
                navigate('/login', { state: { from: '/report' } })
              }
            }}
            onOpenDashboard={() => {
              if (user) {
                navigate(getHomeRouteForRole(user.role))
              } else {
                navigate('/login', { state: { from: '/dashboard' } })
              }
            }}
            onOpenAuth={() => navigate('/login')}
            onLogout={handleLogout}
          />
        }
      />
      <Route path="/login" element={<AuthScreen initialMode="login" />} />
      <Route path="/auth" element={<AuthScreen initialMode="login" />} />
      <Route path="/register" element={<AuthScreen initialMode="register" />} />
      <Route
        path="/report"
        element={<ProtectedRoute>{reportScreen}</ProtectedRoute>}
      />
      <Route
        path="/my-complaints"
        element={
          <ProtectedRoute>
            <MyComplaints />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard
              onHome={() => navigate('/')}
              reportContent={reportBody}
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/officer"
        element={
          <ProtectedRoute roles={['officer', 'admin']}>
            <OfficerDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute roles={['admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
