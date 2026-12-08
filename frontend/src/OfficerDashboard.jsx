import { useEffect, useState } from 'react'
import axios from 'axios'
import DashboardNavbar from './components/DashboardNavbar'
import { useAuth } from './context/AuthContext'
import { API_BASE as API } from './config'

export default function OfficerDashboard() {
  const { user } = useAuth()
  const [cases, setCases] = useState([])
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await axios.get(`${API}/officer/cases`)
      setCases(data)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not load department complaints.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const updateCase = async (caseId, status) => {
    setError('')
    setMsg('')
    try {
      await axios.post(`${API}/officer/cases/${caseId}/update`, {
        status,
        message: note.trim() || `Status updated to ${status} by ${user?.name || 'Officer'}.`,
      })
      setNote('')
      setMsg(`Updated case ${caseId} to ${status}.`)
      await load()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not update complaint.')
    }
  }

  return (
    <div className="min-h-screen bg-[#fdf8f2] text-stone-900">
      <DashboardNavbar />
      <main className="mx-auto max-w-5xl space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
          <div>
            <h1 className="text-2xl font-extrabold text-stone-900">Department Officer Portal</h1>
            <p className="text-sm text-stone-600">
              Assigned department:{' '}
              <span className="font-semibold text-orange-600">
                {user?.department || 'All Departments'}
              </span>
            </p>
          </div>
          <span className="rounded-full bg-[#fdeee0] px-4 py-1.5 text-xs font-bold text-orange-700">
            {cases.length} assigned complaints
          </span>
        </div>

        <div className="rounded-2xl border border-orange-100 bg-white p-4">
          <label className="text-xs font-semibold text-stone-600">
            Resolution / progress note (attached when updating a complaint)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Crew dispatched and drain cleared; photo evidence uploaded."
            className="mt-1.5 w-full rounded-xl border border-orange-200 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        {msg && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700">
            {msg}
          </p>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading department complaints…</p>
        ) : cases.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No complaints assigned to your department yet.
          </div>
        ) : (
          <div className="space-y-3">
            {cases.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{c.id}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-slate-700">
                      {c.status}
                    </span>
                    <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-bold uppercase text-orange-700">
                      {c.severity}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    {c.issue_type.replaceAll('_', ' ')} — {c.location_text || 'No location'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Dept: {c.department_en || 'Unassigned'} · Families affected: {c.affected_count}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateCase(c.id, 'sent')}
                    className="rounded-xl border border-orange-200 bg-[#fdeee0] px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                  >
                    Mark In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCase(c.id, 'escalated')}
                    className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                  >
                    Escalate
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCase(c.id, 'fixed_claimed')}
                    className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Mark Fixed (Request Verify)
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
