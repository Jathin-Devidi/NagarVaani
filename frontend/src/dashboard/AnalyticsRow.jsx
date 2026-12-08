import { useState } from 'react'
import { DASH_I18N } from './format'

export function AnalyticsRow({ timeseries, breakdowns, wards, lang = 'en' }) {
  const [asTable, setAsTable] = useState(false)
  const [wardMode, setWardMode] = useState('worst')
  const t = DASH_I18N[lang] || DASH_I18N.en

  const series = timeseries?.series || []
  const issues = breakdowns?.issue_types || []
  const wardList = [...(wards?.wards || [])].sort((a, b) =>
    wardMode === 'worst' ? b.raw_reports - a.raw_reports : b.resolved_cases - a.resolved_cases
  )
  const maxIssue = Math.max(1, ...issues.map((i) => i.raw_count || 0))

  return (
    <section className="grid gap-5 lg:grid-cols-12">
      {/* Trend & Issue Mix */}
      <div className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-7">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900">Trends &amp; Issue Mix</h3>
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="rounded-lg border border-orange-200 bg-[#fffaf3] px-2.5 py-1 text-xs font-semibold text-orange-700"
          >
            {asTable ? t.viewAsChart : t.viewAsTable}
          </button>
        </div>

        {asTable ? (
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-orange-100 text-stone-500">
                  <th className="py-1.5">Period</th>
                  <th>Reports</th>
                  <th>Resolved</th>
                  <th>Escalations</th>
                </tr>
              </thead>
              <tbody>
                {series.map((s) => (
                  <tr key={s.period} className="border-b border-orange-50">
                    <td className="py-1.5 font-medium">{s.period}</td>
                    <td>{s.reports}</td>
                    <td className="text-emerald-700">{s.resolved}</td>
                    <td className="text-orange-700">{s.escalations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            {issues.length === 0 ? (
              <p className="text-xs text-stone-500">No reports in this filter window.</p>
            ) : (
              issues.map((i) => (
                <div key={i.name} className="space-y-1 text-xs">
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span className="capitalize">{i.name.replaceAll('_', ' ')}</span>
                    <span>{i.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-orange-50">
                    <div
                      className="h-full rounded-full bg-orange-500"
                      style={{ width: `${Math.round(((i.raw_count || 0) / maxIssue) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Ward Leaderboard */}
      <div className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900">Ward Leaderboard</h3>
          <div className="flex gap-1 text-xs font-semibold">
            {['worst', 'improving'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setWardMode(mode)}
                className={`rounded-full px-2.5 py-0.5 capitalize ${
                  wardMode === mode ? 'bg-orange-600 text-white' : 'border border-orange-200 text-stone-600'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-52 space-y-2 overflow-y-auto text-xs">
          {wardList.length === 0 ? (
            <p className="text-stone-500">No ward data yet.</p>
          ) : (
            wardList.map((w) => (
              <div key={`${w.ward_name}-${w.zone}`} className="flex items-center justify-between rounded-xl bg-[#fffaf3] px-3 py-2">
                <div>
                  <p className="font-bold text-stone-900">{w.ward_name}</p>
                  <p className="text-[11px] text-stone-500">{w.zone}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-orange-700">{w.reports} reports</p>
                  <p className="text-[11px] text-stone-500">
                    {w.resolved_cases} resolved · {w.reopen_rate}% reopen
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  )
}

export function VoiceInsights({ voice, breakdowns }) {
  if (!voice) return null
  const funnel = voice.funnel || {}
  const safety = voice.safety || {}
  const langs = breakdowns?.languages || []

  return (
    <section className="grid gap-5 lg:grid-cols-12">
      <div className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-6">
        <h3 className="text-base font-bold text-stone-900">Voice &amp; Language Insights</h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-[#fdeee0] px-3 py-1 font-semibold text-orange-800">
            Voice: {voice.by_source?.voice || 0}
          </span>
          <span className="rounded-full border border-orange-200 bg-white px-3 py-1 font-semibold text-stone-700">
            Text: {voice.by_source?.text || 0}
          </span>
          {langs.map((l) => (
            <span key={l.name} className="rounded-full border border-orange-100 bg-[#fffaf3] px-3 py-1 font-semibold uppercase text-stone-700">
              {l.name}: {l.count}
            </span>
          ))}
        </div>
        <p className="text-xs text-stone-600">
          Voice funnel: {funnel.sessions_started || 0} started → {funnel.issue_captured || 0} issue →{' '}
          {funnel.location_captured || 0} location → {funnel.case_created || 0} created
        </p>
      </div>

      <div className="space-y-2 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-6">
        <h3 className="text-base font-bold text-stone-900">Safety &amp; Voice Quality</h3>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-red-50 p-3">
            <p className="text-lg font-extrabold text-red-600">{safety.emergency_detections || 0}</p>
            <p className="text-[11px] text-stone-600">112 Triggered</p>
          </div>
          <div className="rounded-xl bg-[#fffaf3] p-3">
            <p className="text-lg font-extrabold text-stone-900">{voice.quality?.avg_session_sec || 0}s</p>
            <p className="text-[11px] text-stone-600">Avg Session</p>
          </div>
          <div className="rounded-xl bg-[#fffaf3] p-3">
            <p className="text-lg font-extrabold text-orange-600">{voice.quality?.clarification_turns || 0}</p>
            <p className="text-[11px] text-stone-600">Clarify Turns</p>
          </div>
        </div>
      </div>
    </section>
  )
}
