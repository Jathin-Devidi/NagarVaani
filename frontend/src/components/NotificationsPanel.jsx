import { useMemo, useState } from 'react'
import { useLanguage } from '../context/LanguageContext'

const SEV_STYLE = {
  urgent: 'border-red-200 bg-red-50 text-red-700',
  high: 'border-orange-200 bg-orange-50 text-orange-700',
  medium: 'border-amber-200 bg-amber-50 text-amber-800',
  low: 'border-emerald-200 bg-emerald-50 text-emerald-700',
}

export default function NotificationsPanel({ clusters = [], onInspect }) {
  const { t } = useLanguage()
  const [filter, setFilter] = useState('all')
  const [readIds, setReadIds] = useState([])
  const [dismissedIds, setDismissedIds] = useState([])

  const notifications = useMemo(() => {
    return clusters
      .filter((c) => c.severity === 'urgent' || c.severity === 'high' || c.status === 'fixed_claimed' || c.status === 'escalated')
      .filter((c) => !dismissedIds.includes(c.cluster_id))
      .map((c) => {
        const kind =
          c.status === 'fixed_claimed'
            ? 'verify'
            : c.status === 'escalated'
              ? 'escalated'
              : 'urgent'
        return {
          ...c,
          kind,
          unread: !readIds.includes(c.cluster_id),
        }
      })
  }, [clusters, readIds, dismissedIds])

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications
    return notifications.filter((n) => n.kind === filter)
  }, [notifications, filter])

  const unreadCount = notifications.filter((n) => n.unread).length

  const markAllRead = () => {
    setReadIds(notifications.map((n) => n.cluster_id))
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-[#fff5e9] to-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fdeee0] text-orange-700">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M10 3a4.5 4.5 0 0 0-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0 0 10 3Z" />
              <path d="M8.5 15.5a1.5 1.5 0 0 0 3 0" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-stone-900">{t('notificationsTitle')}</h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-orange-500 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">{t('notificationsSubtitle')}</p>
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="rounded-xl border border-orange-200 bg-[#fffaf3] px-3.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-[#fdeee0]"
          >
            Mark all as read
          </button>
        )}
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `All (${notifications.length})` },
          { id: 'urgent', label: 'Urgent' },
          { id: 'verify', label: 'Needs Verification' },
          { id: 'escalated', label: 'Escalated' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === tab.id
                ? 'bg-orange-500 text-white shadow-xs'
                : 'border border-orange-200 bg-white text-stone-600 hover:bg-orange-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notification Feed */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-orange-100 bg-white p-10 text-center shadow-xs">
            <p className="text-sm font-bold text-stone-800">You’re all caught up</p>
            <p className="mt-1 text-xs text-stone-500">
              No active civic alerts match this filter right now.
            </p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.cluster_id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-xs transition ${
                n.unread
                  ? 'border-orange-200 bg-[#fffaf3]'
                  : 'border-orange-100 bg-white opacity-90'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                    n.unread ? 'bg-orange-600' : 'bg-stone-300'
                  }`}
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-stone-900">
                      {n.location_text || 'Reported spot'} · {(n.issue_type || 'issue').replaceAll('_', ' ')}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        SEV_STYLE[n.severity] || SEV_STYLE.medium
                      }`}
                    >
                      {n.severity}
                    </span>
                    <span className="rounded-full bg-[#fdeee0] px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">
                      {n.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stone-600">
                    {n.kind === 'verify'
                      ? 'Department marked this fixed — resident confirmation needed.'
                      : n.kind === 'escalated'
                        ? 'SLA deadline exceeded — escalated to senior municipal tier.'
                        : 'High-priority civic issue requiring immediate attention.'}{' '}
                    ({n.families || 1} {(n.families || 1) === 1 ? 'family' : 'families'} affected)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {n.unread && (
                  <button
                    type="button"
                    onClick={() => setReadIds((prev) => [...prev, n.cluster_id])}
                    className="rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:bg-orange-50"
                  >
                    Mark read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setReadIds((prev) => [...prev, n.cluster_id])
                    onInspect?.(n)
                  }}
                  className="rounded-xl bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => setDismissedIds((prev) => [...prev, n.cluster_id])}
                  className="rounded-lg px-2 py-1.5 text-xs font-bold text-stone-400 hover:bg-orange-50 hover:text-stone-700"
                >
                  ✕
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
