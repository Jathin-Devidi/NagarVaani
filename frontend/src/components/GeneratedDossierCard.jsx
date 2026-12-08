export default function GeneratedDossierCard({ report }) {
  if (!report) return null

  const sevBadge = {
    Urgent: 'border-red-200 bg-red-100 text-red-700',
    High: 'border-orange-200 bg-orange-100 text-orange-700',
    Medium: 'border-amber-200 bg-amber-100 text-amber-800',
    Low: 'border-slate-200 bg-slate-100 text-slate-700',
  }[report.severity] || 'border-amber-200 bg-amber-100 text-amber-800'

  return (
    <div className="space-y-4 rounded-2xl border border-orange-200/80 bg-white p-5 shadow-xs">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-orange-600">
            <span>Official Civic Dossier</span>
            <span>•</span>
            <span>{report.case_id}</span>
          </div>
          <h3 className="mt-0.5 text-base font-bold text-stone-900">
            {report.formal_title}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${sevBadge}`}>
            {report.severity} · {report.sla_hours}h SLA
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            {report.status === 'DRAFT' ? 'Structured' : '✓ Dispatched'}
          </span>
        </div>
      </div>

      {/* Routing Metadata Grid */}
      <div className="grid grid-cols-1 gap-3 rounded-xl bg-[#fffaf3] p-3 text-xs sm:grid-cols-3">
        <div>
          <span className="block text-stone-400">Routed Authority</span>
          <strong className="text-stone-800">{report.department_name}</strong>
        </div>
        <div>
          <span className="block text-stone-400">Municipal Jurisdiction</span>
          <strong className="text-stone-800">{report.ward} ({report.zone})</strong>
        </div>
        <div>
          <span className="block text-stone-400">Category</span>
          <strong className="text-stone-800">{report.issue_category}</strong>
        </div>
      </div>

      {/* Formal Problem Statement & Action */}
      <div className="space-y-2 text-xs leading-relaxed text-stone-700">
        <div>
          <span className="font-semibold text-stone-900">Executive Summary: </span>
          {report.executive_summary}
        </div>
        <div>
          <span className="font-semibold text-stone-900">Recommended Field Action: </span>
          {report.recommended_action}
        </div>
      </div>

      {/* Impact Tags + Native Citizen Confirmation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2">
        <div className="flex flex-wrap gap-1.5">
          {(report.impact_tags || []).map((tag) => (
            <span key={tag} className="rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
              #{tag}
            </span>
          ))}
        </div>
        <span className="text-xs italic text-stone-500">
          {report.citizen_confirmation_native}
        </span>
      </div>
    </div>
  )
}
