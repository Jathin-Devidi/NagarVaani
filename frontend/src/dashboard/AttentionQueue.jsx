import { SEVERITY_META } from './format'

export function AttentionQueue({ data, loading, error, onOpenCase, onMarkFixed, onRunFollowup }) {
  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        Attention queue error: {error}
      </div>
    )
  }

  const items = data?.items || []

  return (
    <section className="flex h-full flex-col justify-between space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-stone-900">Needs Attention Now</h2>
          <button
            type="button"
            onClick={onRunFollowup}
            className="rounded-full border border-orange-200 bg-[#fdeee0] px-2.5 py-1 text-[11px] font-semibold text-orange-800 hover:bg-orange-200"
          >
            Run follow-up
          </button>
        </div>

        {loading && !data ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-orange-50" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="rounded-xl border border-orange-100 bg-[#fffaf3] p-4 text-xs text-stone-600">
            No active cases require urgent attention right now.
          </p>
        ) : (
          <ul className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {items.map((item) => {
              const sev = SEVERITY_META[item.severity] || SEVERITY_META.medium
              const breached = item.days_past_sla >= 0
              return (
                <li
                  key={item.case_id}
                  className="space-y-2 rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-stone-900">
                        {item.case_id} · {item.issue_type.replaceAll('_', ' ')}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {item.ward_name} · {item.affected_count} families · L{item.escalation_level}
                      </p>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${sev.badge}`}>
                      {sev.icon} {sev.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`font-semibold ${breached ? 'text-red-600' : 'text-emerald-700'}`}>
                      {breached
                        ? `Breached by ${item.days_past_sla}d`
                        : `Due in ${Math.abs(item.days_past_sla)}d`}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenCase(item.case_id)}
                        className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-orange-50"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onMarkFixed(item.case_id)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        Mark fixed
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

export function HotspotList({ clusters = [], loading }) {
  const top = [...clusters].sort((a, b) => b.families - a.families).slice(0, 6)

  return (
    <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div>
        <h2 className="text-base font-bold text-stone-900">Top Neighborhood Hotspots</h2>
        <p className="text-[11px] text-stone-500">Aggregate clusters ranked by families affected.</p>
      </div>

      {loading && !clusters.length ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-orange-50" />
          ))}
        </div>
      ) : top.length === 0 ? (
        <p className="rounded-xl border border-orange-100 bg-[#fffaf3] p-4 text-xs text-stone-600">
          No active hotspots yet. Seed demo data or submit a report.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {top.map((c, idx) => {
            const pillMap = {
              urgent: 'bg-red-100 text-red-700 border border-red-200',
              high: 'bg-orange-100 text-orange-700 border border-orange-200',
              medium: 'bg-amber-100 text-amber-800 border border-amber-200',
              low: 'bg-slate-100 text-slate-700 border border-slate-200',
            }
            return (
              <li
                key={c.cluster_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs"
              >
                <div>
                  <p className="font-bold text-stone-900">
                    #{idx + 1} · {c.ward_name || 'Reported Area'} · {c.issue_type.replaceAll('_', ' ')}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {c.families} {c.families === 1 ? 'family' : 'families'} · Status: {c.status}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${pillMap[c.severity] || pillMap.medium}`}>
                  {c.severity}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
