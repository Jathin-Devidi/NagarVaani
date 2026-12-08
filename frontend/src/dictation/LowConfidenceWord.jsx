import { useState } from 'react'

export default function LowConfidenceWord({ span, onReplace }) {
  const [open, setOpen] = useState(false)
  const alts = span.alternatives || []

  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="border-b-2 border-dotted border-amber-500 px-0.5 font-medium text-stone-900 hover:bg-amber-50"
        title="Low confidence word — tap for alternatives"
      >
        {span.word}
      </button>
      {open && alts.length > 0 && (
        <span className="absolute left-0 top-full z-30 mt-1 flex gap-1 rounded-xl border border-orange-200 bg-white p-1.5 text-xs shadow-lg">
          {alts.map((alt) => (
            <button
              key={alt}
              type="button"
              onClick={() => {
                onReplace(span.word, alt)
                setOpen(false)
              }}
              className="rounded-lg bg-[#fffaf3] px-2 py-1 font-semibold text-orange-700 hover:bg-[#fdeee0]"
            >
              {alt}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
