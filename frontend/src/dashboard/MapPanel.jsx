import { useMemo, useState } from 'react'
import LiveSatelliteMap from '../LiveSatelliteMap'
import { SEVERITY_META } from './format'

export default function MapPanel({
  clusters = [],
  reports = [],
  layers = null,
  view = 'community',
  loading = false,
  onSelectCase,
}) {
  const [showClusters, setShowClusters] = useState(true)
  const [showReports, setShowReports] = useState(false)
  const [showFlood, setShowFlood] = useState(false)
  const [timelinePct, setTimelinePct] = useState(100)
  const [mapQuery, setMapQuery] = useState('')
  const [activeAddress, setActiveAddress] = useState('')

  const filteredClusters = useMemo(() => {
    if (!clusters.length) return []
    const sorted = [...clusters].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
    const take = Math.max(1, Math.ceil((timelinePct / 100) * sorted.length))
    return sorted.slice(0, take)
  }, [clusters, timelinePct])

  const mapItems = useMemo(() => {
    const items = []
    if (showClusters) items.push(...filteredClusters)
    if (showReports) {
      reports.forEach((r, idx) => {
        items.push({
          cluster_id: `rep-${idx}`,
          lat: r.lat,
          lng: r.lng,
          families: 1,
          issue_type: r.issue_type,
          location_text: view === 'community' ? 'Approximate (~100m)' : `Report ${r.id || ''}`,
          severity: r.severity,
          status: r.status,
        })
      })
    }
    if (showFlood && layers?.flood_points?.features) {
      layers.flood_points.features.forEach((f, idx) => {
        const coords = f.geometry?.coordinates || []
        if (coords.length >= 2) {
          items.push({
            cluster_id: `flood-${idx}`,
            lat: coords[1],
            lng: coords[0],
            families: 1,
            issue_type: 'flood_reference',
            location_text: f.properties?.name || 'Known flood point (Reference)',
            severity: 'high',
            status: 'reference',
          })
        }
      })
    }
    return items
  }, [showClusters, showReports, showFlood, filteredClusters, reports, layers, view])

  return (
    <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-stone-900">Neighborhood Cluster Map</h2>
          <p className="text-[11px] text-stone-500">
            {view === 'community'
              ? 'Public mode: coordinates rounded (~100m), personal text hidden.'
              : 'Authority mode: exact coordinates and cluster actions enabled.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setShowClusters((v) => !v)}
            className={`rounded-full border px-2.5 py-1 ${
              showClusters ? 'border-orange-500 bg-[#fdeee0] text-orange-800' : 'border-stone-200 text-stone-600'
            }`}
          >
            Clusters (Live)
          </button>
          <button
            type="button"
            onClick={() => setShowReports((v) => !v)}
            className={`rounded-full border px-2.5 py-1 ${
              showReports ? 'border-orange-500 bg-[#fdeee0] text-orange-800' : 'border-stone-200 text-stone-600'
            }`}
          >
            Reports (Live)
          </button>
          <button
            type="button"
            onClick={() => setShowFlood((v) => !v)}
            className={`rounded-full border px-2.5 py-1 ${
              showFlood ? 'border-orange-500 bg-[#fdeee0] text-orange-800' : 'border-stone-200 text-stone-600'
            }`}
          >
            Flood points (Reference)
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (mapQuery.trim()) setActiveAddress(mapQuery.trim())
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={mapQuery}
          onChange={(e) => setMapQuery(e.target.value)}
          placeholder="Search any address or landmark on map (e.g. Madhapur, Kondapur)…"
          className="w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-1.5 text-xs text-stone-800 placeholder:text-stone-400 focus:border-orange-500 focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          className="shrink-0 rounded-xl bg-orange-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-600"
        >
          Go
        </button>
      </form>

      {loading && !clusters.length ? (
        <div className="h-[380px] animate-pulse rounded-xl bg-orange-50" />
      ) : clusters.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-orange-200 bg-[#fffaf3] p-6 text-center text-sm text-stone-600">
          <p className="font-semibold">No geo-tagged clusters match your filters.</p>
          <p className="mt-1 text-xs text-stone-500">Try clearing filters or loading demo data.</p>
        </div>
      ) : (
        <LiveSatelliteMap clusters={mapItems} address={activeAddress} height={390} compact />
      )}

      {/* Timeline Replay Slider */}
      {clusters.length > 1 && (
        <div className="flex items-center gap-3 rounded-xl border border-orange-100 bg-[#fffaf3] px-3 py-2 text-xs">
          <label htmlFor="timeline-slider" className="shrink-0 font-semibold text-stone-700">
            Timeline replay ({filteredClusters.length}/{clusters.length})
          </label>
          <input
            id="timeline-slider"
            type="range"
            min={10}
            max={100}
            step={10}
            value={timelinePct}
            onChange={(e) => setTimelinePct(Number(e.target.value))}
            className="w-full accent-orange-600"
          />
        </div>
      )}

      {/* Legend + Quick Open */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap gap-2">
          {Object.entries(SEVERITY_META).map(([k, meta]) => (
            <span key={k} className={`rounded-full border px-2 py-0.5 font-semibold ${meta.badge}`}>
              {meta.icon} {meta.label}
            </span>
          ))}
        </div>
        {view === 'authority' && clusters[0]?.case_ids?.[0] && (
          <button
            type="button"
            onClick={() => onSelectCase?.(clusters[0].case_ids[0])}
            className="font-semibold text-orange-700 hover:underline"
          >
            Inspect top cluster ({clusters[0].case_ids[0]}) →
          </button>
        )}
      </div>
    </section>
  )
}
