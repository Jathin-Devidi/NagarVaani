import { useState } from 'react'

export default function ReportDraftCard({ draft, onConfirm, confirming }) {
  const [issueType, setIssueType] = useState(draft.intake?.issue_type || 'other')
  const [locationText, setLocationText] = useState(draft.intake?.location_text || '')
  const [durationDays, setDurationDays] = useState(draft.intake?.duration_days ?? '')
  const [waterInHomes, setWaterInHomes] = useState(Boolean(draft.intake?.water_in_homes))
  const [vulnerable, setVulnerable] = useState(Boolean(draft.intake?.vulnerable))

  const triage = draft.triage || {}
  const safety = draft.safety || {}
  const complaint = draft.complaint || {}
  const lang = draft.intake?.language || 'en'

  return (
    <section className="space-y-4 rounded-2xl border border-orange-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-extrabold text-stone-900">Structured Report Draft</h3>
        <span className="rounded-full bg-[#fdeee0] px-3 py-0.5 text-xs font-bold uppercase text-orange-700">
          {triage.severity || 'medium'}
        </span>
      </div>

      {safety.emergency && (
        <a
          href="tel:112"
          className="block rounded-full bg-red-600 px-5 py-2.5 text-center text-sm font-bold text-white"
        >
          {safety.emergency_action?.label || 'Call 112 (Emergency)'}
        </a>
      )}

      <div className="grid gap-3 text-xs sm:grid-cols-3">
        <div>
          <label className="font-semibold text-stone-600">Issue type</label>
          <select
            value={issueType}
            onChange={(e) => setIssueType(e.target.value)}
            className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-2.5 py-2 font-medium"
          >
            <option value="drain_overflow">Drain overflow</option>
            <option value="water_logging">Water logging</option>
            <option value="streetlight">Streetlight</option>
            <option value="garbage">Garbage</option>
            <option value="road_damage">Road damage</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="font-semibold text-stone-600">Location</label>
          <input
            type="text"
            value={locationText}
            onChange={(e) => setLocationText(e.target.value)}
            className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-2.5 py-2 font-medium"
          />
        </div>
        <div>
          <label className="font-semibold text-stone-600">Duration (days)</label>
          <input
            type="number"
            value={durationDays}
            onChange={(e) => setDurationDays(e.target.value)}
            className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-2.5 py-2 font-medium"
          />
        </div>
      </div>

      <div className="rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs">
        <p className="font-bold text-orange-700">
          Department: {triage.department?.[lang] || triage.department?.en}
        </p>
        <ul className="mt-1 list-disc pl-4 text-stone-600">
          {(triage.reasons || []).map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>

      {complaint.subject && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
          <p className="font-bold text-emerald-800">{complaint.subject}</p>
          <pre className="whitespace-pre-wrap text-stone-700">{complaint.body}</pre>
          {complaint.resident_copy && (
            <p className="rounded-lg bg-white p-2 text-stone-700">{complaint.resident_copy}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-4 text-xs font-medium text-stone-700">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={waterInHomes}
            onChange={(e) => setWaterInHomes(e.target.checked)}
            className="h-4 w-4 rounded border-orange-300 text-orange-600"
          />
          Water entering homes
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={vulnerable}
            onChange={(e) => setVulnerable(e.target.checked)}
            className="h-4 w-4 rounded border-orange-300 text-orange-600"
          />
          Elderly / children / disabled affected
        </label>
      </div>

      <button
        type="button"
        disabled={confirming}
        onClick={() =>
          onConfirm({
            issue_type: issueType,
            location_text: locationText,
            duration_days: durationDays === '' ? null : Number(durationDays),
            water_in_homes: waterInHomes,
            vulnerable,
          })
        }
        className="w-full rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {confirming ? 'Structuring & preparing GHMC email…' : 'Confirm Structured Data & Prepare GHMC / Municipal Email →'}
      </button>
    </section>
  )
}
