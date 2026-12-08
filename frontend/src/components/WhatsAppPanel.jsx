import { useEffect, useState } from 'react'
import axios from 'axios'
import { useLanguage } from '../context/LanguageContext'
import { API_BASE as API } from '../config'

const KIND_BADGE = {
  issue_taken: 'border-orange-200 bg-orange-50 text-orange-700',
  in_progress: 'border-teal-200 bg-teal-50 text-teal-700',
  escalation_reminder: 'border-amber-200 bg-amber-50 text-amber-800',
  resolution_check: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  resolution_confirmed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  reopened: 'border-red-200 bg-red-50 text-red-700',
}

export default function WhatsAppPanel({ clusters = [] }) {
  const { t } = useLanguage()
  const [status, setStatus] = useState(null)
  const [messages, setMessages] = useState([])
  const [caseId, setCaseId] = useState('')
  const [kind, setKind] = useState('in_progress')
  const [phone, setPhone] = useState('')
  const [replyText, setReplyText] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        axios.get(`${API}/whatsapp/status`),
        axios.get(`${API}/whatsapp/messages?limit=30`),
      ])
      setStatus(sRes.data)
      setMessages(mRes.data)
      if (!caseId && clusters.length > 0) {
        setCaseId(clusters[0].case_ids?.[0] || '')
      }
    } catch {
      setFeedback('Could not load WhatsApp agent logs.')
    }
  }

  useEffect(() => {
    load()
  }, [])

  const sendManual = async (e) => {
    e.preventDefault()
    if (!caseId.trim()) return
    setBusy(true)
    setFeedback('')
    try {
      await axios.post(`${API}/whatsapp/send`, {
        case_id: caseId.trim(),
        kind,
        to_phone: phone.trim() || null,
        note: 'Manual update triggered from dashboard.',
      })
      setFeedback(`WhatsApp '${kind}' update logged for ${caseId.trim()}.`)
      await load()
    } catch (err) {
      setFeedback(err?.response?.data?.detail || 'Could not send WhatsApp update.')
    } finally {
      setBusy(false)
    }
  }

  const runReminders = async () => {
    setBusy(true)
    setFeedback('')
    try {
      const { data } = await axios.post(`${API}/whatsapp/reminders/run`)
      setFeedback(`Sent ${data.sent_count} WhatsApp reminder(s) for active/pending cases.`)
      await load()
    } catch {
      setFeedback('Could not run reminders.')
    } finally {
      setBusy(false)
    }
  }

  const simulateReply = async (e) => {
    e.preventDefault()
    if (!replyText.trim()) return
    setBusy(true)
    setFeedback('')
    try {
      const { data } = await axios.post(`${API}/whatsapp/webhook`, {
        from_phone: phone.trim() || '+919000000000',
        text: replyText.trim(),
      })
      setFeedback(
        data.ok
          ? `Reply processed: case ${data.case_id} → ${data.action}.`
          : data.reply || 'Reply ignored.'
      )
      setReplyText('')
      await load()
    } catch {
      setFeedback('Could not process inbound reply.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-[#fff5e9] to-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-stone-900">{t('whatsappTitle')}</h2>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-700">
              {status?.mode || 'dry_run'}
            </span>
          </div>
          <p className="text-xs text-stone-500">{t('whatsappSubtitle')}</p>
        </div>

        <button
          type="button"
          onClick={runReminders}
          disabled={busy}
          className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-600 disabled:opacity-50"
        >
          Run Due Reminders
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {feedback}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-4 lg:col-span-5">
          <form onSubmit={sendManual} className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-extrabold text-stone-900">Send Case Update</h3>
            <div>
              <label className="text-xs font-semibold text-stone-600">Case ID</label>
              <input
                type="text"
                value={caseId}
                onChange={(e) => setCaseId(e.target.value)}
                placeholder="e.g. C-1234ABCD"
                className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-stone-600">Message Type</label>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-2 text-xs"
                >
                  <option value="issue_taken">Issue Taken</option>
                  <option value="in_progress">Process Update</option>
                  <option value="escalation_reminder">Escalation Reminder</option>
                  <option value="resolution_check">Ask If Resolved</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-stone-600">Resident Phone (optional)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91..."
                  className="mt-1 w-full rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || !caseId.trim()}
              className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Send WhatsApp Message
            </button>
          </form>

          <form onSubmit={simulateReply} className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-extrabold text-stone-900">Two-Way WhatsApp Loop (Officer &amp; Citizen)</h3>
            <p className="text-[11px] text-stone-500">
              Officers reply <code className="font-mono">FIXED C-XXXX</code>; residents tap the Resolution Truth poll below.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="FIXED C-XXXX or YES C-XXXX"
                className="flex-1 rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !replyText.trim()}
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
              >
                Process
              </button>
            </div>
            {caseId && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setReplyText(`FIXED ${caseId}`)}
                  className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800"
                >
                  Officer: FIXED {caseId}
                </button>
                <button
                  type="button"
                  onClick={() => setReplyText(`YES ${caseId}`)}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                >
                  ✅ Yes, It&apos;s Fixed
                </button>
                <button
                  type="button"
                  onClick={() => setReplyText(`NO ${caseId}`)}
                  className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                >
                  ❌ Still Broken (Reopen)
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Message Log */}
        <div className="space-y-3 rounded-2xl border border-orange-100 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-stone-900">Recent WhatsApp Messages ({messages.length})</h3>
            <button
              type="button"
              onClick={load}
              className="rounded-lg border border-orange-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-orange-50"
            >
              Refresh
            </button>
          </div>
          <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <p className="py-6 text-center text-xs text-stone-500">
                No WhatsApp messages logged yet. Submit a report or click Run Due Reminders.
              </p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="rounded-xl border border-orange-100 bg-[#fffaf4] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-stone-900">{m.case_id}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          KIND_BADGE[m.kind] || KIND_BADGE.in_progress
                        }`}
                      >
                        {m.kind.replaceAll('_', ' ')}
                      </span>
                    </div>
                    <span className="text-[11px] text-stone-400">
                      {m.to_phone_masked} · {m.dry_run ? 'Dry Run' : 'Sent'}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-stone-700">{m.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
