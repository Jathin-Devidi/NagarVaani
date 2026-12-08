import { API_BASE as API } from '../config'

export default function CaseDetailCard({ caseObj }) {
  if (!caseObj) return null
  const data = caseObj.data || {}
  const atts = data.attachments || []
  const mediaUrls = atts.length
    ? atts.map((a) => ({
        url: a.url || `/uploads/${caseObj.id}/${a.filename}`,
        kind: a.kind || (/\.(mp4|webm|mov)$/i.test(a.filename || '') ? 'video' : 'image'),
        name: a.original_name || a.filename,
      }))
    : (data.media_urls || []).map((u, idx) => ({
        url: u,
        kind: /\.(mp4|webm|mov)$/i.test(u) ? 'video' : 'image',
        name: `Evidence ${idx + 1}`,
      }))

  const sevBadge = {
    urgent: 'border-red-200 bg-red-100 text-red-700',
    high: 'border-orange-200 bg-orange-100 text-orange-700',
    medium: 'border-amber-200 bg-amber-100 text-amber-800',
    low: 'border-slate-200 bg-slate-100 text-slate-700',
  }[caseObj.severity] || 'border-amber-200 bg-amber-100 text-amber-800'

  return (
    <div className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-orange-100 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-orange-600">
            {caseObj.id} · {(caseObj.issue_type || 'other').replaceAll('_', ' ')}
          </p>
          <h3 className="mt-0.5 text-base font-extrabold text-stone-900">
            {data.formal_title || data.location_text || 'Civic Report'}
          </h3>
          <p className="text-xs text-stone-500">
            {data.ward_name ? `Ward ${data.ward_id || ''} ${data.ward_name} (${data.zone || ''})` : data.location_text || 'Hyderabad'}
            {data.department_en ? ` · ${data.department_en}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${sevBadge}`}>
            {caseObj.severity}
          </span>
          <span className="rounded-full bg-[#fdeee0] px-2.5 py-0.5 text-[10px] font-bold uppercase text-orange-700">
            {(caseObj.status || 'open').replaceAll('_', ' ')}
          </span>
        </div>
      </div>

      {(data.summary_en || data.recommended_action || data.original_text) && (
        <div className="space-y-1.5 rounded-xl bg-[#fffaf3] p-3 text-xs text-stone-700">
          {data.summary_en && (
            <p>
              <strong className="text-stone-900">Executive Summary: </strong>
              {data.summary_en}
            </p>
          )}
          {data.recommended_action && (
            <p>
              <strong className="text-stone-900">Recommended Action: </strong>
              {data.recommended_action}
            </p>
          )}
          {data.original_text && (
            <p className="text-stone-600">
              <strong className="text-stone-900">Report Details: </strong>
              &ldquo;{data.original_text}&rdquo;
            </p>
          )}
        </div>
      )}

      {(data.location_context?.weather || data.location_context?.flood_point || data.weather_note) && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {data.location_context?.weather && (
            <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 font-semibold text-orange-700">
              Rain next 24h: {data.location_context.weather.rain_next_24h_mm} mm ({data.location_context.weather.source || 'Open-Meteo'})
            </span>
          )}
          {data.location_context?.flood_point && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
              Near flood point: {data.location_context.flood_point.name} ({data.location_context.flood_point.distance_m}m)
            </span>
          )}
          {data.weather_note && (
            <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 font-semibold text-red-700">
              {data.weather_note}
            </span>
          )}
        </div>
      )}

      {data.visual_observations?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {data.visual_observations.map((obs) => (
            <span key={obs} className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-800">
              Vision: {obs}
            </span>
          ))}
        </div>
      )}

      {mediaUrls.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
            Uploaded Evidence ({mediaUrls.length})
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {mediaUrls.map((m) => (
              <div key={m.url} className="overflow-hidden rounded-xl border border-orange-100 bg-[#fffaf3]">
                {m.kind === 'video' ? (
                  <video src={`${API}${m.url}`} controls className="h-28 w-full object-cover" />
                ) : (
                  <a href={`${API}${m.url}`} target="_blank" rel="noreferrer">
                    <img src={`${API}${m.url}`} alt={m.name} className="h-28 w-full object-cover transition hover:scale-105" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-stone-500">Timeline</p>
        <a
          href={`${API}/cases/${caseObj.id}/dossier.pdf`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
        >
          Download Grievance Dossier (PDF)
        </a>
      </div>

      <ol className="space-y-2 border-l-2 border-orange-200 pl-4">
        {(caseObj.events || []).map((e, i) => (
          <li key={i} className="text-xs text-stone-700">
            <span className="block text-[11px] text-stone-400">{(e.ts || '').replace('T', ' ')}</span>
            {e.message}
          </li>
        ))}
      </ol>
    </div>
  )
}
