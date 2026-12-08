export function NagarVaaniMark({ className = 'h-10 w-10 shrink-0' }) {
  return (
    <svg viewBox="0 0 120 110" className={className} fill="none" aria-hidden="true">
      {/* Sweeping orange arc */}
      <path
        d="M24 72A42 42 0 1 1 82 22"
        stroke="#f97316"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* City skyline & green trees */}
      <g opacity="0.9">
        <rect x="46" y="58" width="10" height="22" rx="1.5" fill="#fdba74" />
        <rect x="58" y="64" width="9" height="16" rx="1.5" fill="#fb923c" />
        <rect x="69" y="52" width="12" height="28" rx="1.5" fill="#fdba74" />
        <circle cx="87" cy="70" r="8" fill="#4d7c0f" />
        <circle cx="93" cy="73" r="6" fill="#65a30d" />
      </g>
      {/* Green & orange ground swooshes */}
      <path d="M18 88c22-10 52-10 86 2-28-4-58-2-86-2Z" fill="#4d7c0f" />
      <path d="M12 94c24-8 48-6 72 4-24-4-48-2-72-4Z" fill="#ea580c" />
      {/* Megaphone */}
      <g transform="rotate(-14 48 50)">
        <rect x="20" y="42" width="16" height="16" rx="4" fill="#dc2626" />
        <path d="M36 42 L68 28 L68 72 L36 58 Z" fill="#f97316" />
        <ellipse cx="68" cy="50" rx="6" ry="22" fill="#fff7ed" stroke="#ea580c" strokeWidth="3.5" />
        <path d="M27 57 L32 76 L40 74 L35 57 Z" fill="#c2410c" />
      </g>
      {/* Sound rays */}
      <path d="M84 36 L98 26" stroke="#f59e0b" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M88 47 L104 45" stroke="#f97316" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M85 58 L98 63" stroke="#f59e0b" strokeWidth="4.5" strokeLinecap="round" />
    </svg>
  )
}

export default function NagarVaaniLogo({
  showTagline = true,
  compact = false,
  dark = false,
  textClassName = '',
}) {
  return (
    <span className="inline-flex items-center gap-2.5 text-left">
      <NagarVaaniMark className={compact ? 'h-9 w-9 shrink-0' : 'h-11 w-11 shrink-0'} />
      <span className={textClassName}>
        <span
          className={`block font-extrabold leading-none tracking-tight ${
            compact ? 'text-xl' : 'text-2xl'
          } ${dark ? 'text-white' : 'text-stone-900'}`}
        >
          Nagar<span className="text-orange-600">Vaani</span>
        </span>
        {showTagline && (
          <span
            className={`mt-1 block text-[10px] font-medium tracking-wide ${
              dark ? 'text-slate-300' : 'text-stone-600'
            }`}
          >
            Speak • Report • See Change
          </span>
        )}
      </span>
    </span>
  )
}
