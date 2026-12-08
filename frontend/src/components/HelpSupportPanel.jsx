import { useState } from 'react'
import { useLanguage } from '../context/LanguageContext'

const FAQS = [
  {
    q: 'How does voice dictation work in Telugu, Hindi, and English?',
    a: 'Tap Speak in Report an Issue, accept the consent prompt, and speak naturally—even mixing English landmarks like "drainage" or "KPHB". You can edit any word inline before generating and confirming your report.',
  },
  {
    q: 'What happens when multiple families report the same spot?',
    a: 'Reports within 150 m for the same issue type are automatically grouped into a single cluster, raising priority and tracking affected families without double-counting.',
  },
  {
    q: 'How are SLA escalations and fix verifications handled?',
    a: 'Each severity has an SLA window (Urgent: 1d, High: 2d, Medium: 3d, Low: 5d). When a department marks a case fixed, residents verify whether it truly holds; if not, it reopens automatically.',
  },
]

export default function HelpSupportPanel({ onGoHome, onStartReport }) {
  const { t } = useLanguage()
  const [openIdx, setOpenIdx] = useState(0)

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-[#fff5e9] to-white p-5 shadow-xs">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900">{t('helpTitle')}</h2>
          <p className="text-xs text-stone-500">{t('helpSubtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onStartReport && (
            <button
              type="button"
              onClick={onStartReport}
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
            >
              + Report an Issue
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="rounded-xl border border-orange-200 bg-[#fffaf3] px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-orange-50"
          >
            Public Home Page
          </button>
        </div>
      </div>

      {/* Emergency Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <div>
          <p className="font-extrabold">Immediate Life-Safety Emergency?</p>
          <p className="text-xs text-red-800">
            For live electric wires, building collapse, fire, or severe flooding inside homes, call emergency services immediately.
          </p>
        </div>
        <a
          href="tel:112"
          className="rounded-full bg-red-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-700"
        >
          Call 112 Now
        </a>
      </div>

      {/* 3-step workflow */}
      <div className="grid gap-4 md:grid-cols-3">
        {[
          { step: '01', title: 'Dictate or Type', desc: 'Speak in Telugu, Hindi, or English, or drop a pin on the satellite map.', badge: 'bg-orange-100 text-orange-700', border: 'border-orange-200/70 bg-orange-50/40' },
          { step: '02', title: 'Triage & Route', desc: 'NagarVaani checks ward boundaries, flood risk, and prepares the department complaint.', badge: 'bg-teal-100 text-teal-700', border: 'border-teal-200/70 bg-teal-50/30' },
          { step: '03', title: 'Track & Verify', desc: 'Follow SLA escalations and confirm whether the municipal fix actually holds.', badge: 'bg-emerald-100 text-emerald-700', border: 'border-emerald-200/70 bg-emerald-50/30' },
        ].map((card) => (
          <div key={card.step} className={`rounded-2xl border p-5 shadow-xs ${card.border}`}>
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${card.badge}`}>
              STEP {card.step}
            </span>
            <h3 className="mt-2 text-sm font-extrabold text-stone-900">{card.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">{card.desc}</p>
          </div>
        ))}
      </div>

      {/* FAQ Accordion */}
      <div className="space-y-2 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-extrabold text-stone-900">Frequently Asked Questions</h3>
        <div className="divide-y divide-orange-100">
          {FAQS.map((item, idx) => (
            <div key={item.q} className="py-3">
              <button
                type="button"
                onClick={() => setOpenIdx(openIdx === idx ? -1 : idx)}
                className="flex w-full items-center justify-between text-left text-xs font-bold text-stone-900 sm:text-sm"
              >
                <span>{item.q}</span>
                <span className="ml-2 text-orange-600">{openIdx === idx ? '−' : '+'}</span>
              </button>
              {openIdx === idx && (
                <p className="mt-2 text-xs leading-relaxed text-stone-600">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
