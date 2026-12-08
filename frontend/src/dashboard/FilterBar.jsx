import { useState } from 'react'

export default function FilterBar({ filters, setFilter, clearFilters }) {
  const [openMobile, setOpenMobile] = useState(false)
  const activeEntries = Object.entries(filters)

  const controls = (
    <div className="flex flex-wrap items-center gap-2.5">
      <input
        type="date"
        aria-label="From date"
        value={filters.from || ''}
        onChange={(e) => setFilter('from', e.target.value)}
        className="rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs text-stone-700"
      />
      <input
        type="date"
        aria-label="To date"
        value={filters.to || ''}
        onChange={(e) => setFilter('to', e.target.value)}
        className="rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs text-stone-700"
      />
      <input
        type="text"
        aria-label="Ward filter"
        placeholder="Ward name"
        value={filters.ward || ''}
        onChange={(e) => setFilter('ward', e.target.value)}
        className="w-32 rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs text-stone-700"
      />
      <input
        type="text"
        aria-label="Zone filter"
        placeholder="Zone"
        value={filters.zone || ''}
        onChange={(e) => setFilter('zone', e.target.value)}
        className="w-28 rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs text-stone-700"
      />
      <select
        aria-label="Issue type"
        value={filters.issue_type || ''}
        onChange={(e) => setFilter('issue_type', e.target.value)}
        className="min-w-[130px] rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
      >
        <option value="">All issues</option>
        <option value="drain_overflow">Drain overflow</option>
        <option value="water_logging">Water logging</option>
        <option value="streetlight">Streetlight</option>
        <option value="garbage">Garbage</option>
        <option value="road_damage">Road damage</option>
        <option value="other">Other</option>
      </select>
      <select
        aria-label="Severity"
        value={filters.severity || ''}
        onChange={(e) => setFilter('severity', e.target.value)}
        className="min-w-[135px] rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
      >
        <option value="">All severities</option>
        <option value="urgent">Urgent</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select
        aria-label="Status"
        value={filters.status || ''}
        onChange={(e) => setFilter('status', e.target.value)}
        className="min-w-[130px] rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
      >
        <option value="">All statuses</option>
        <option value="open">Open</option>
        <option value="sent">Sent</option>
        <option value="escalated">Escalated</option>
        <option value="fixed_claimed">Fixed claimed</option>
        <option value="reopened">Reopened</option>
        <option value="verified">Verified</option>
      </select>
      <select
        aria-label="Report language"
        value={filters.language || ''}
        onChange={(e) => setFilter('language', e.target.value)}
        className="min-w-[135px] rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
      >
        <option value="">All languages</option>
        <option value="en">English</option>
        <option value="te">తెలుగు</option>
        <option value="hi">हिन्दी</option>
      </select>
      <select
        aria-label="Report source"
        value={filters.source || ''}
        onChange={(e) => setFilter('source', e.target.value)}
        className="min-w-[125px] rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
      >
        <option value="">All sources</option>
        <option value="text">Text</option>
        <option value="voice">Voice</option>
      </select>
    </div>
  )

  return (
    <section className="sticky top-0 z-20 space-y-2 rounded-2xl border border-orange-100 bg-[#fffaf3]/95 p-3 shadow-xs backdrop-blur">
      <div className="flex items-center justify-between lg:hidden">
        <span className="text-xs font-bold uppercase tracking-wide text-stone-600">
          Filters ({activeEntries.length})
        </span>
        <button
          type="button"
          onClick={() => setOpenMobile((o) => !o)}
          className="rounded-lg border border-orange-200 bg-white px-3 py-1 text-xs font-semibold text-orange-700"
        >
          {openMobile ? 'Hide filters' : 'Show filters'}
        </button>
      </div>

      <div className={`${openMobile ? 'block' : 'hidden'} lg:block`}>{controls}</div>

      {activeEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {activeEntries.map(([k, v]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k, '')}
              className="rounded-full border border-orange-200 bg-[#fdeee0] px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 hover:bg-orange-200"
            >
              {k}: {v} ×
            </button>
          ))}
          <button
            type="button"
            onClick={clearFilters}
            className="text-[11px] font-semibold text-stone-500 underline hover:text-stone-800"
          >
            Clear all
          </button>
        </div>
      )}
    </section>
  )
}
