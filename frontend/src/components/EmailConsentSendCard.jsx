import { useEffect, useState } from 'react'
import axios from 'axios'
import { useLanguage } from '../context/LanguageContext'
import { API_BASE as API } from '../config'

const MODE_BADGE = {
  dry_run: 'border-amber-200 bg-amber-50 text-amber-800',
  sandbox: 'border-teal-200 bg-teal-50 text-teal-800',
  live: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

const STEPS = ['queued', 'sent', 'delivered', 'reply']

export default function EmailConsentSendCard({ caseId }) {
  const { t } = useLanguage()
  const [preview, setPreview] = useState(null)
  const [descOverride, setDescOverride] = useState('')
  const [consentSend, setConsentSend] = useState(false)
  const [consentContact, setConsentContact] = useState(false)
  const [repName, setRepName] = useState('')
  const [repPhone, setRepPhone] = useState('')
  const [removedAtts, setRemovedAtts] = useState([])
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [sentResult, setSentResult] = useState(null)
  const [outboxRows, setOutboxRows] = useState([])
  const [modalEmail, setModalEmail] = useState(null)
  const [error, setError] = useState('')

  const loadPreview = async (contactFlag = consentContact) => {
    if (!caseId) return
    setError('')
    try {
      const { data } = await axios.post(`${API}/cases/${caseId}/email/preview`, {
        consent_contact: contactFlag,
        reporter_name: repName,
        reporter_phone: repPhone,
        description_override: descOverride || null,
      })
      setPreview(data)
      const hist = await axios.get(`${API}/cases/${caseId}/email`)
      setOutboxRows(hist.data.outbox || [])
    } catch {
      setError('Could not load email preview.')
    }
  }

  useEffect(() => {
    loadPreview()
  }, [caseId])

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    setUploading(true)
    setError('')
    const fd = new FormData()
    files.slice(0, 3).forEach((f) => fd.append('files', f))
    try {
      await axios.post(`${API}/cases/${caseId}/attachments`, fd)
      await loadPreview()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Photo upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleSend = async () => {
    if (!consentSend) return
    setSending(true)
    setError('')
    try {
      const { data } = await axios.post(`${API}/cases/${caseId}/email/send`, {
        consent: true,
        consent_contact: consentContact,
        reporter_name: repName,
        reporter_phone: repPhone,
        description_override: descOverride || null,
        removed_attachments: removedAtts,
      })
      setSentResult(data)
      await loadPreview()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Email send failed.')
    } finally {
      setSending(false)
    }
  }

  if (!caseId || !preview) return null

  const plan = preview.recipient_plan || {}
  const primary = plan.primary || []
  const officeNames = primary.map((r) => r.office_name).join(', ') || 'Municipal Office'
  const activeAtts = (preview.attachments || []).filter((a) => !removedAtts.includes(a.filename))
  const latest = outboxRows[0] || sentResult?.outbox

  return (
    <section className="space-y-4 rounded-2xl border border-orange-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-stone-900">
            {t('emailCardTitle')}: {officeNames}
          </h3>
          <p className="text-[11px] text-stone-500">{preview.notice}</p>
        </div>
        <span
          className={`rounded-full border px-3 py-0.5 text-[11px] font-bold uppercase ${
            MODE_BADGE[preview.mode] || MODE_BADGE.dry_run
          }`}
        >
          {preview.mode.replace('_', ' ')}
        </span>
      </div>

      {/* Recipient Chips */}
      <div className="flex flex-wrap gap-2">
        {primary.map((r) => (
          <span
            key={r.email}
            className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1 text-xs font-semibold text-stone-800"
          >
            <span>{r.office_name} ({r.email})</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                r.verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {r.verified ? 'Verified' : 'Unverified'}
            </span>
          </span>
        ))}
      </div>

      {plan.needs_verified_recipient && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {plan.notes?.[0] || 'No verified recipient exists for this area. Use the official hand-off options below.'}
        </div>
      )}

      {/* Photo Attachments */}
      <div className="space-y-2 rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-stone-800">Photos &amp; Videos (up to 3, EXIF GPS stripped)</span>
          <label className="cursor-pointer rounded-full border border-orange-200 bg-white px-3 py-1 font-semibold text-orange-700 hover:bg-orange-50">
            {uploading ? 'Uploading…' : '+ Attach Photo / Video'}
            <input type="file" accept="image/*,video/*" multiple onChange={handlePhotoUpload} className="hidden" />
          </label>
        </div>
        {activeAtts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeAtts.map((a) => (
              <span key={a.filename} className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 border border-orange-200">
                <span>{a.original_name || a.filename}</span>
                {a.people_detected && <span className="text-red-600 font-bold">(face flagged)</span>}
                <button
                  type="button"
                  onClick={() => setRemovedAtts((p) => [...p, a.filename])}
                  className="text-stone-400 hover:text-red-600 font-bold"
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Editable free-text description + Email Draft */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-stone-600">
          Optional note edit (structured facts remain locked)
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={descOverride}
            onChange={(e) => setDescOverride(e.target.value)}
            placeholder="Refine your free-text description if needed…"
            className="flex-1 rounded-xl border border-orange-200 bg-[#fffaf3] px-3 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => loadPreview()}
            className="rounded-xl border border-orange-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-orange-50"
          >
            Refresh Draft
          </button>
        </div>

        <div className="rounded-xl border border-orange-100 bg-[#fffaf3] p-3 text-xs">
          <p className="font-bold text-stone-900">{preview.draft?.subject}</p>
          <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans text-stone-700">
            {preview.draft?.body}
          </pre>
          {preview.draft?.resident_copy && (
            <p className="mt-2 rounded-lg bg-white p-2 text-stone-700">{preview.draft.resident_copy}</p>
          )}
        </div>
      </div>

      {/* Consent Controls */}
      <div className="space-y-2 rounded-xl border border-orange-200 bg-[#fdeee0]/60 p-3.5 text-xs">
        <label className="flex items-start gap-2 font-semibold text-stone-800">
          <input
            type="checkbox"
            checked={consentSend}
            onChange={(e) => setConsentSend(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-orange-300 text-orange-600"
          />
          <span>{t('emailConsentLabel')}</span>
        </label>

        <label className="flex items-start gap-2 text-stone-700">
          <input
            type="checkbox"
            checked={consentContact}
            onChange={(e) => {
              const v = e.target.checked
              setConsentContact(v)
              loadPreview(v)
            }}
            className="mt-0.5 h-4 w-4 rounded border-orange-300 text-orange-600"
          />
          <span>Share my name &amp; phone number in the email body (optional, off by default)</span>
        </label>

        {consentContact && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <input
              type="text"
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              placeholder="Your name"
              className="rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={repPhone}
              onChange={(e) => setRepPhone(e.target.value)}
              placeholder="Phone number"
              className="rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        )}

        <button
          type="button"
          disabled={!consentSend || sending}
          onClick={handleSend}
          className="mt-2 w-full rounded-xl bg-orange-500 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-orange-600 disabled:opacity-50"
        >
          {sending ? 'Sending to GHMC / Municipal Office…' : `${t('sendToOffice')} (${officeNames})`}
        </button>
      </div>

      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

      {/* Delivery Tracker */}
      {latest && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-900">Delivery Tracker ({latest.id})</span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-bold uppercase text-emerald-700">
              {latest.status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            {STEPS.map((st, idx) => {
              const active = latest.status === st || (latest.status === 'sent' && idx <= 1) || (latest.status === 'delivered' && idx <= 2)
              return (
                <span key={st} className={active ? 'text-emerald-700' : 'text-stone-400'}>
                  {idx > 0 ? '→ ' : ''}{st.toUpperCase()}
                </span>
              )
            })}
          </div>
          {latest.last_error && <p className="text-red-600">{latest.last_error}</p>}
          {sentResult?.whatsapp && (
            <p className="rounded-lg bg-white p-2 font-medium text-emerald-800">
              WhatsApp update sent ({sentResult.whatsapp.to_phone_masked}, {sentResult.whatsapp.dry_run ? 'dry-run' : 'live'}): {sentResult.whatsapp.body}
            </p>
          )}
          <p className="text-[11px] text-stone-600">
            Note: Email reaches an officer directly but does not create an official GHMC grievance ID.
          </p>
        </div>
      )}

      {/* Parallel Official Hand-off */}
      <div className="flex flex-wrap gap-2 border-t border-orange-100 pt-3 text-xs">
        <a href="tel:155304" className="rounded-full bg-orange-500 px-3 py-1.5 font-semibold text-white">
          Call 155304
        </a>
        <a href="tel:04021111111" className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1.5 font-semibold text-stone-700">
          040-2111-1111
        </a>
        <a
          href="https://www.ghmc.gov.in"
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1.5 font-semibold text-stone-700"
        >
          GHMC Grievance Portal
        </a>
        <a
          href={`${API}/cases/${caseId}/dossier.pdf`}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"
        >
          Download Grievance Dossier (PDF)
        </a>
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(preview.draft?.body || '')}
          className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1.5 font-semibold text-stone-700"
        >
          Copy Complaint
        </button>
      </div>

      {/* Email History */}
      {outboxRows.length > 0 && (
        <div className="space-y-1.5 border-t border-orange-100 pt-3 text-xs">
          <p className="font-bold text-stone-700">Email History ({outboxRows.length})</p>
          {outboxRows.map((row) => (
            <div key={row.id} className="flex items-center justify-between rounded-lg bg-[#fffaf3] px-3 py-2">
              <span className="truncate font-medium text-stone-800">
                {row.kind} · {row.status} · {row.created_at}
              </span>
              <button
                type="button"
                onClick={() => setModalEmail(row)}
                className="font-semibold text-orange-600 hover:underline"
              >
                View email
              </button>
            </div>
          ))}
        </div>
      )}

      {modalEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4">
          <div className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-orange-100 pb-2">
              <span className="font-bold text-stone-900">{modalEmail.subject}</span>
              <button type="button" onClick={() => setModalEmail(null)} className="font-bold text-stone-500">✕</button>
            </div>
            <pre className="mt-3 whitespace-pre-wrap font-sans text-stone-700">{modalEmail.body_text}</pre>
          </div>
        </div>
      )}
    </section>
  )
}
