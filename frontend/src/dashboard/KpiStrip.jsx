import KpiCard from './KpiCard'
import { DASH_I18N } from './format'

export default function KpiStrip({ kpis, loading, error, filters, setFilter, lang = 'en' }) {
  const t = DASH_I18N[lang] || DASH_I18N.en

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700">
        KPI strip unavailable: {error}
      </div>
    )
  }

  if (loading && !kpis) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl border border-orange-100 bg-white p-4" />
        ))}
      </div>
    )
  }

  if (!kpis) return null

  const cards = [
    {
      label: t.totalReports,
      value: kpis.total_reports,
      tooltip: 'Total reports matching active filters.',
      onClick: () => setFilter('status', ''),
    },
    {
      label: t.openCases,
      value: kpis.open_cases,
      tooltip: 'Cases with status open, sent, escalated, or reopened.',
      accent: 'text-orange-600',
      onClick: () => setFilter('status', 'open'),
      active: filters.status === 'open',
    },
    {
      label: t.familiesAffected,
      value: kpis.families_affected,
      tooltip: 'Sum of distinct households across all clusters (no double counting).',
      onClick: () => setFilter('status', ''),
    },
    {
      label: t.activeClusters,
      value: kpis.active_clusters,
      tooltip: 'Clusters with 2+ reports not yet verified.',
      accent: 'text-orange-700',
      onClick: () => setFilter('status', ''),
    },
    {
      label: t.urgentOpen,
      value: kpis.urgent_open,
      tooltip: 'Open cases with severity urgent.',
      accent: 'text-red-600',
      onClick: () => setFilter('severity', filters.severity === 'urgent' ? '' : 'urgent'),
      active: filters.severity === 'urgent',
    },
    {
      label: t.slaBreached,
      value: kpis.sla_breached,
      tooltip: 'Active cases past their severity SLA by sim_now().',
      accent: 'text-red-600',
      onClick: () => setFilter('status', 'escalated'),
      active: filters.status === 'escalated',
    },
    {
      label: t.verifiedRate,
      value: kpis.verified_resolution_rate,
      suffix: '%',
      tooltip: 'verified / (verified + reopened). Shows n/a when denominator is 0.',
      accent: 'text-emerald-600',
      onClick: () => setFilter('status', 'verified'),
      active: filters.status === 'verified',
    },
    {
      label: t.reopenRate,
      value: kpis.reopen_rate,
      suffix: '%',
      tooltip: 'reopened / (fixed_claimed + verified + reopened).',
      accent: 'text-amber-600',
      onClick: () => setFilter('status', 'reopened'),
      active: filters.status === 'reopened',
    },
    {
      label: t.medianFix,
      value: kpis.median_days_to_fix,
      suffix: ' d',
      tooltip: 'Median days from created_at to verified resolved_at.',
      accent: 'text-emerald-700',
      onClick: () => setFilter('status', 'verified'),
    },
  ]

  const row1 = cards.slice(0, 5)

  return (
    <section aria-label="Key Performance Indicators">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {row1.map((c) => (
          <KpiCard key={c.label} {...c} lang={lang} />
        ))}
      </div>
    </section>
  )
}
