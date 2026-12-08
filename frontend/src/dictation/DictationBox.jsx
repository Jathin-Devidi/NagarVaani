import { useState } from 'react'
import axios from 'axios'
import ConsentCard from './ConsentCard'
import LowConfidenceWord from './LowConfidenceWord'
import ReportDraftCard from './ReportDraftCard'
import AgentTraceDrawer from '../components/AgentTraceDrawer'
import GeneratedDossierCard from '../components/GeneratedDossierCard'
import { useDictation } from './useDictation'
import { useLanguage } from '../context/LanguageContext'

const API_BASE = 'http://localhost:8000'
const LANG_CHIPS = [
  { code: 'auto', label: 'Auto' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'en', label: 'English' },
]

export default function DictationBox({ coords, initialText = '', onUseLocation, onCaseCreated }) {
  const { lang: appLang, setLang: setAppLang, t } = useLanguage()
  const [langHint, setLangHint] = useState('auto')
  const [consented, setConsented] = useState(false)
  const [showConsent, setShowConsent] = useState(false)
  const [storeTranscript, setStoreTranscript] = useState(false)
  const [liveSafety, setLiveSafety] = useState(null)
  const [trace, setTrace] = useState([])
  const [draft, setDraft] = useState(null)
  const [clarify, setClarify] = useState('')
  const [generating, setGenerating] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [mediaFiles, setMediaFiles] = useState([])
  const [error, setError] = useState('')

  const dict = useDictation({
    langHint,
    appLang,
    storeTranscript,
    initialText,
    onSafetyEvent: (evt) => setLiveSafety(evt),
  })

  const handleMicTap = () => {
    if (dict.phase === 'listening' || dict.phase === 'paused') {
      dict.stop()
      return
    }
    if (!consented) {
      setShowConsent(true)
      return
    }
    dict.start()
  }

  const lowSpans = dict.segments.flatMap((s) => s.lowConfSpans || [])
  const segLangs = [...new Set(dict.segments.map((s) => s.lang).filter(Boolean))]

  const generateReport = async () => {
    if (!dict.text.trim() || generating) return
    setGenerating(true)
    setError('')
    setClarify('')
    setTrace([
      { label: 'Transcribed Voice / Text', detail: `Lang: ${(langHint === 'auto' ? appLang : langHint).toUpperCase()}` },
      { label: 'Checking Safety (tel:112)', detail: 'Deterministic guard' },
      { label: 'Geocoding Ward & Zone', detail: coords ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : 'Text landmark' },
      { label: 'Preparing Official Complaint', detail: 'GHMC / HMWSSB' },
    ])
    try {
      const { data } = await axios.post(`${API_BASE}/reports/from-dictation`, {
        transcript: dict.text,
        segment_langs: segLangs,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        source: 'voice_dictation',
        engine_used: dict.engineUsed,
        edited_after_dictation: dict.editedAfter,
        store_transcript: storeTranscript,
      })
      const b = data.location_context?.boundary || {}
      const w = data.location_context?.weather || {}
      setTrace([
        { label: 'Transcribed Voice / Text', detail: `Detected: ${(data.intake?.language || 'en').toUpperCase()}` },
        { label: 'Geocoded Ward & Zone', detail: b.ward_name ? `Ward ${b.ward_id || ''} · ${b.ward_name} (${b.zone || ''})` : (data.intake?.location_text || 'Parsed') },
        { label: 'Classified & Routed', detail: data.triage?.department?.en || 'GHMC' },
        { label: 'Checked Open-Meteo Weather', detail: w.rain_next_24h_mm != null ? `Rain 24h: ${w.rain_next_24h_mm} mm` : 'Checked' },
        { label: 'Drafted Official Complaint', detail: `Severity: ${(data.triage?.severity || 'medium').toUpperCase()}` },
      ])
      if (data.needs_clarification) {
        setClarify(data.clarification_question)
      } else {
        setDraft(data)
      }
      if (data.safety?.emergency) {
        setLiveSafety({
          emergency: true,
          message: data.safety.messages?.[0] || 'Emergency detected. Call 112.',
          href: 'tel:112',
        })
      }
    } catch {
      setError('Could not generate report from dictation.')
    } finally {
      setGenerating(false)
    }
  }

  const handleMediaPick = (e) => {
    const picked = Array.from(e.target.files || [])
    if (!picked.length) return
    setMediaFiles((prev) => [...prev, ...picked].slice(0, 3))
    e.target.value = ''
  }

  const confirmDraft = async (edits) => {
    if (!draft) return
    setConfirming(true)
    setError('')
    try {
      const { data } = await axios.post(`${API_BASE}/reports/${draft.draft_id}/confirm`, edits)
      if (mediaFiles.length > 0 && data.id) {
        const fd = new FormData()
        mediaFiles.slice(0, 3).forEach((f) => fd.append('files', f))
        await axios.post(`${API_BASE}/cases/${data.id}/attachments`, fd).catch(() => {})
      }
      setDraft(null)
      setMediaFiles([])
      setTrace([])
      onCaseCreated?.(data)
    } catch {
      setError('Could not confirm report.')
    } finally {
      setConfirming(false)
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-orange-700">
          Voice Dictation &amp; Auto-Report
        </p>
        <div className="flex flex-wrap gap-1">
          {LANG_CHIPS.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => {
                setLangHint(c.code)
                if (c.code !== 'auto') setAppLang(c.code)
              }}
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                langHint === c.code
                  ? 'bg-orange-500 text-white'
                  : 'border border-orange-200 bg-[#fffaf3] text-stone-700'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {showConsent && (
        <ConsentCard
          lang={langHint === 'auto' ? 'en' : langHint}
          storeTranscript={storeTranscript}
          onToggleStore={setStoreTranscript}
          onAccept={() => {
            setConsented(true)
            setShowConsent(false)
            dict.start()
          }}
          onCancel={() => setShowConsent(false)}
        />
      )}

      {liveSafety?.emergency && (
        <a
          href={liveSafety.href || 'tel:112'}
          className="block rounded-2xl bg-red-600 px-5 py-3 text-center text-sm font-bold text-white shadow-xs"
        >
          {liveSafety.message} (Tap to Call 112)
        </a>
      )}

      {clarify && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          {clarify}
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {dict.text}
      </div>

      <textarea
        rows={4}
        aria-label="Dictated civic report"
        value={dict.text}
        onChange={(e) => dict.handleManualEdit(e.target.value)}
        placeholder={t('dictatePlaceholder')}
        className="w-full rounded-2xl border border-orange-200 bg-[#fffaf3]/60 p-3.5 text-base text-stone-900 focus:border-orange-500 focus:bg-white focus:outline-none"
      />

      {lowSpans.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <span>Tap to fix uncertain words:</span>
          {lowSpans.map((sp, i) => (
            <LowConfidenceWord key={i} span={sp} onReplace={dict.replaceWord} />
          ))}
        </div>
      )}

      {/* Image & Video Evidence Upload */}
      <div className="space-y-2 rounded-2xl border border-dashed border-orange-200 bg-[#fffaf3]/70 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-stone-700">
            Evidence Photos / Videos (up to 3 · JPG, PNG, WEBP, MP4, WEBM)
          </span>
          <label className="cursor-pointer rounded-full border border-orange-200 bg-white px-3 py-1.5 font-semibold text-orange-700 hover:bg-orange-50">
            + Upload Image / Video
            <input
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleMediaPick}
              className="hidden"
            />
          </label>
        </div>
        {mediaFiles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {mediaFiles.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-2.5 py-1 font-medium text-stone-800"
              >
                <span className="rounded bg-[#fdeee0] px-1.5 py-0.5 text-[10px] font-bold uppercase text-orange-700">
                  {f.type.startsWith('video/') ? 'Video' : 'Photo'}
                </span>
                <span className="max-w-[160px] truncate">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setMediaFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="font-bold text-stone-400 hover:text-red-600"
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Live level meter + controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleMicTap}
          aria-label={dict.phase === 'listening' ? 'Stop dictation' : 'Start dictation'}
          className={`rounded-full px-4 py-2 text-xs font-semibold text-white ${
            dict.phase === 'listening' ? 'bg-red-600' : 'bg-stone-800 hover:bg-stone-900'
          }`}
        >
          {dict.phase === 'listening' ? t('stopBtn') : dict.phase === 'processing' ? 'Transcribing…' : t('speakBtn')}
        </button>

        {onUseLocation && (
          <button
            type="button"
            onClick={onUseLocation}
            className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-orange-50"
          >
            {t('useLocation')}
          </button>
        )}

        {dict.phase === 'listening' && (
          <button
            type="button"
            onClick={dict.pause}
            className="rounded-full border border-orange-200 px-3 py-2 text-xs font-semibold text-stone-700"
          >
            {t('pauseBtn')}
          </button>
        )}
        {dict.phase === 'paused' && (
          <button
            type="button"
            onClick={dict.resume}
            className="rounded-full border border-orange-200 px-3 py-2 text-xs font-semibold text-orange-700"
          >
            {t('resumeBtn')}
          </button>
        )}
        {dict.segments.length > 0 && (
          <button
            type="button"
            onClick={dict.undoLast}
            className="rounded-full border border-orange-200 px-3 py-2 text-xs font-semibold text-stone-600"
          >
            {t('undoBtn')}
          </button>
        )}

        {dict.phase === 'listening' && (
          <div className="h-2 w-24 overflow-hidden rounded-full bg-orange-100" title="Mic level">
            <div className="h-full bg-orange-500 transition-all" style={{ width: `${dict.level}%` }} />
          </div>
        )}

        <button
          type="button"
          disabled={!dict.text.trim() || generating}
          onClick={generateReport}
          className="ml-auto rounded-full bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
        >
          {generating ? t('generating') : t('generateReport')}
        </button>
      </div>

      {dict.notice && <p className="text-xs text-amber-700">{dict.notice}</p>}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      <AgentTraceDrawer steps={trace} open={trace.length > 0} />

      {draft && (
        <div className="space-y-4">
          <GeneratedDossierCard report={draft.structured_dossier} />
          <ReportDraftCard draft={draft} onConfirm={confirmDraft} confirming={confirming} />
        </div>
      )}
    </section>
  )
}
