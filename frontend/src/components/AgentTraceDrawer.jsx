export default function AgentTraceDrawer({ steps = [], open = true, onClose }) {
  if (!open || !steps.length) return null

  return (
    <div className="space-y-2.5 rounded-2xl border border-orange-200 bg-gradient-to-r from-[#fff5e9] to-[#fffaf3] p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
          <p className="text-xs font-extrabold uppercase tracking-wide text-orange-700">
            Live Agent Reasoning Trace
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold text-stone-400 hover:text-stone-700"
          >
            ✕
          </button>
        )}
      </div>

      <ol className="space-y-1.5">
        {steps.map((s, idx) => (
          <li
            key={s.label || idx}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-100 bg-white px-3 py-2 text-xs"
          >
            <span className="flex items-center gap-2 font-semibold text-stone-800">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-extrabold text-emerald-700">
                {idx + 1}
              </span>
              <span>{s.label}</span>
            </span>
            {s.detail && (
              <span className="rounded-full bg-[#fdeee0] px-2.5 py-0.5 text-[11px] font-semibold text-orange-700">
                {s.detail}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
