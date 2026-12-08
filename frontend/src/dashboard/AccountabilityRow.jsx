import { useState } from 'react'
import { formatNum } from './format'

export default function AccountabilityRow({ sla, dispatch, loading, lang = 'en' }) {
  const [sortBy, setSortBy] = useState('cases')

  if (loading && !sla) {
    return <div className="h-44 animate-pulse rounded-2xl border border-orange-100 bg-white" />
  }
  if (!sla) return null

  const truth = sla.resolution_truth || {}
  const funnel = sla.escalation_funnel || {}
  const depts = [...(sla.departments || [])].sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0))
  const channels = dispatch?.channels || []

  const funnelSteps = [
    { label: 'Reported', val: funnel.reported || 0 },
    { label: 'Dept Notified', val: funnel.notified || 0 },
    { label: 'Escalated L1', val: funnel.escalated_l1 || 0 },
    { label: 'Escalated L2', val: funnel.escalated_l2 || 0 },
    { label: 'Exhausted', val: funnel.exhausted || 0 },
  ]

  return (
    <section className="grid gap-5 lg:grid-cols-12">
      {/* Resolution Truth (Flagship Metric) */}
      <div className="space-y-3 rounded-2xl border border-orange-200 bg-gradient-to-br from-[#fffaf3] to-[#fdeee0] p-5 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900">Resolution Truth</h3>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase text-orange-700">
            Paper vs Reality
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white p-3">
            <p className="text-xl font-extrabold text-stone-900">{formatNum(truth.claimed_fixed, lang)}</p>
            <p className="text-[11px] text-stone-500">Claimed Fixed</p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-xl font-extrabold text-emerald-600">{formatNum(truth.resident_verified, lang)}</p>
            <p className="text-[11px] text-stone-500">Verified</p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-xl font-extrabold text-red-600">{formatNum(truth.resident_rejected_reopened, lang)}</p>
            <p className="text-[11px] text-stone-500">Rejected</p>
          </div>
        </div>
        {(() => {
          const v = truth.resident_verified || 0
          const r = truth.resident_rejected_reopened || 0
          const c = Math.max((truth.claimed_fixed || 0) - v - r, 0)
          const tot = Math.max(v + r + c, 1)
          return (
            <div className="space-y-1">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/80">
                <div style={{ width: `${(v / tot) * 100}%` }} className="bg-emerald-500" title="Resident Verified" />
                <div style={{ width: `${(c / tot) * 100}%` }} className="bg-amber-400" title="Awaiting Resident Poll" />
                <div style={{ width: `${(r / tot) * 100}%` }} className="bg-red-500" title="Resident Rejected" />
              </div>
              <div className="flex justify-between text-[10px] font-semibold text-stone-600">
                <span className="text-emerald-700">Verified: {v}</span>
                <span className="text-amber-700">Awaiting Poll: {c}</span>
                <span className="text-red-700">Rejected: {r}</span>
              </div>
            </div>
          )
        })()}
        <p className="rounded-xl bg-white/80 px-3 py-2 text-xs text-stone-700">
          Residents rejected{' '}
          <strong className="text-red-600">
            {truth.rejected_pct === null ? 'n/a' : `${truth.rejected_pct}%`}
          </strong>{' '}
          of department-claimed fixes.
        </p>
      </div>

      {/* SLA Compliance & Escalation Funnel */}
      <div className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900">SLA Compliance</h3>
          <span className="text-lg font-extrabold text-orange-600">
            {sla.sla_compliance_pct === null ? 'n/a' : `${sla.sla_compliance_pct}%`}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          {(sla.by_severity || []).map((s) => (
            <div key={s.severity} className="rounded-xl border border-orange-100 bg-[#fffaf3] px-3 py-2">
              <div className="flex justify-between font-semibold capitalize">
                <span>{s.severity} ({s.sla_days}d)</span>
                <span className={s.breached > 0 ? 'text-red-600' : 'text-emerald-600'}>
                  {s.breached} breached
                </span>
              </div>
            </div>
          ))}
        </div>
        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
            Escalation Funnel
          </p>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {funnelSteps.map((st, idx) => (
              <span key={st.label} className="rounded-lg border border-orange-100 bg-[#fffaf3] px-2 py-1 font-semibold text-stone-700">
                {idx > 0 ? '→ ' : ''}{st.label}: {st.val}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Department Performance & Dispatch Reliability */}
      <div className="space-y-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900">Departments &amp; Dispatch</h3>
          <select
            aria-label="Sort departments"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-orange-200 bg-[#fffaf3] px-2 py-1 text-[11px] font-semibold"
          >
            <option value="cases">Sort: Cases</option>
            <option value="breaching">Sort: Breaching</option>
            <option value="reopen_rate">Sort: Reopen %</option>
          </select>
        </div>

        <div className="max-h-32 space-y-1.5 overflow-y-auto text-xs">
          {depts.length === 0 ? (
            <p className="text-stone-500">No department data yet.</p>
          ) : (
            depts.map((d) => (
              <div key={d.department} className="flex items-center justify-between rounded-lg bg-[#fffaf3] px-2.5 py-1.5">
                <span className="truncate font-semibold text-stone-800">{d.department}</span>
                <span className="shrink-0 text-stone-600">
                  {d.cases} cases · {d.breaching} breach · {d.reopen_rate}% reopen
                </span>
              </div>
            ))
          )}
        </div>

        <div className="border-t border-orange-100 pt-2">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500">
            Dispatch Reliability ({dispatch?.email_mode || 'dry_run'})
          </p>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {channels.map((ch) => (
              <span key={ch.channel} className="rounded-lg border border-orange-100 bg-[#fffaf3] px-2.5 py-1 font-medium text-stone-700">
                <strong className="uppercase">{ch.channel}</strong>: {ch.ok + ch.dry_run} ok / {ch.failed} fail
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
