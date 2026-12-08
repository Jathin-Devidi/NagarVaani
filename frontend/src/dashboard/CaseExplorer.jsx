import { exportCsvUrl } from './api'
import { formatDate, SEVERITY_META } from './format'

export function CaseTable({
  cases = [],
  view = 'community',
  filters = {},
  page = 1,
  setPage,
  onSelectCase,
  lang = 'en',
}) {
  return (
    <section className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-stone-900">Case Explorer ({cases.length})</h3>
        {view === 'authority' && (
          <a
            href={exportCsvUrl(filters, view)}
            className="rounded-full border border-orange-200 bg-[#fdeee0] px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-200"
          >
            Export CSV
          </a>
        )}
      </div>

      {cases.length === 0 ? (
        <p className="text-xs text-stone-500">No cases match your current filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-orange-100 text-stone-500">
                <th className="py-2">ID</th>
                <th>Created</th>
                <th>Ward</th>
                <th>Issue</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Families</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => {
                const sev = SEVERITY_META[c.severity] || SEVERITY_META.medium
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCase(c.id)}
                    className="cursor-pointer border-b border-orange-50 hover:bg-[#fffaf3]"
                  >
                    <td className="py-2 font-bold text-stone-900">{c.id}</td>
                    <td className="text-stone-500">{formatDate(c.created_at, lang)}</td>
                    <td>{c.ward_name || '—'}</td>
                    <td className="capitalize">{(c.issue_type || '').replaceAll('_', ' ')}</td>
                    <td>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${sev.badge}`}>
                        {sev.icon} {sev.label}
                      </span>
                    </td>
                    <td className="font-semibold uppercase text-orange-700">{c.status}</td>
                    <td>{c.affected_count || 1}</td>
                    <td className="uppercase text-stone-500">{c.source || 'text'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 text-xs">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
          className="rounded-lg border border-orange-200 px-3 py-1 disabled:opacity-40"
        >
          Prev
        </button>
        <span className="font-semibold text-stone-600">Page {page}</span>
        <button
          type="button"
          disabled={cases.length < 15}
          onClick={() => setPage(page + 1)}
          className="rounded-lg border border-orange-200 px-3 py-1 disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </section>
  )
}

export function CaseDrawer({ detail, view = 'community', onClose, onMarkFixed, onRunFollowup }) {
  if (!detail) return null
  const d = detail.data || {}
  const events = detail.events || []

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-900/30 backdrop-blur-xs">
      <div className="h-full w-full max-w-md space-y-4 overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-orange-100 pb-3">
          <div>
            <p className="text-xs font-bold uppercase text-orange-600">{detail.status}</p>
            <h3 className="text-lg font-extrabold text-stone-900">{detail.id}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-orange-200 px-3 py-1 text-xs font-semibold"
          >
            Close ✕
          </button>
        </div>

        <div className="space-y-1 rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs">
          <p><strong>Issue:</strong> {(detail.issue_type || '').replaceAll('_', ' ')}</p>
          <p><strong>Severity:</strong> {detail.severity}</p>
          <p><strong>Ward / Zone:</strong> {d.ward_name || '—'} ({d.zone || '—'})</p>
          <p><strong>Affected families:</strong> {d.affected_count || 1}</p>
          {view === 'authority' && d.original_text && (
            <p><strong>Report:</strong> {d.original_text}</p>
          )}
        </div>

        {view === 'authority' && (
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => onMarkFixed(detail.id)}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
            >
              Mark fixed
            </button>
            <button
              type="button"
              onClick={onRunFollowup}
              className="rounded-xl border border-orange-200 bg-[#fdeee0] px-3.5 py-2 font-semibold text-orange-800"
            >
              Run follow-up
            </button>
          </div>
        )}

        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">
            Audit Timeline ({events.length})
          </h4>
          <ol className="space-y-2 border-l-2 border-orange-200 pl-4">
            {events.map((ev, i) => (
              <li key={i} className="text-xs text-stone-700">
                <span className="block text-[10px] font-semibold uppercase text-orange-600">
                  {ev.kind} · {ev.ts.replace('T', ' ')}
                </span>
                {ev.message}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}
