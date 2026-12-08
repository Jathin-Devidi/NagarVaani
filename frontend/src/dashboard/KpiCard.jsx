import { formatNum } from './format'

export default function KpiCard({
  label,
  value,
  suffix = '',
  tooltip,
  accent = 'text-stone-900',
  onClick,
  active = false,
  lang = 'en',
}) {
  const isNull = value === null || value === undefined
  const display = isNull ? 'n/a' : `${formatNum(value, lang)}${suffix}`

  return (
    <button
      type="button"
      onClick={onClick}
      title={tooltip}
      aria-label={`${label}: ${display}. ${tooltip || ''}`}
      className={`min-w-[165px] flex-1 rounded-2xl border p-4 text-left shadow-xs transition ${
        active
          ? 'border-orange-500 bg-[#fdeee0]'
          : 'border-orange-100 bg-white hover:border-orange-300'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs font-semibold text-stone-500">{label}</p>
        <span className="text-[10px] text-stone-400" title={tooltip}>ⓘ</span>
      </div>
      <p className={`mt-1.5 text-2xl font-extrabold tracking-tight ${isNull ? 'text-stone-400' : accent}`}>
        {display}
      </p>
      {isNull && (
        <p className="mt-0.5 text-[10px] text-stone-400">No closed claims yet</p>
      )}
    </button>
  )
}
