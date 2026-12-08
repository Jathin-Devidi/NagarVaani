import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import DashboardNavbar from './components/DashboardNavbar'
import CaseDetailCard from './components/CaseDetailCard'
import { API_BASE as API } from './config'

export default function MyComplaints() {
  const [cases, setCases] = useState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await axios.get(`${API}/cases/my`)
      setCases(data)
      if (data.length > 0) {
        openCase(data[0].id)
      }
    } catch {
      setError('Could not load your complaints.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const openCase = async (id) => {
    try {
      const { data } = await axios.get(`${API}/cases/${id}`)
      setSelected(data)
    } catch {
      setError('Could not load complaint timeline.')
    }
  }

  return (
    <div className="min-h-screen bg-[#fdf8f2] text-stone-900">
      <DashboardNavbar />
      <main className="mx-auto max-w-4xl space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
          <div>
            <h1 className="text-2xl font-extrabold text-stone-900">My Complaints</h1>
            <p className="text-sm text-stone-600">Personal civic reports submitted from your account.</p>
          </div>
          <Link
            to="/report"
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            + Report New Issue
          </Link>
        </div>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}

        {loading ? (
          <p className="text-sm text-stone-500">Loading your complaints…</p>
        ) : cases.length === 0 ? (
          <div className="rounded-2xl border border-orange-100 bg-white p-6 text-sm text-stone-600">
            You haven’t submitted any complaints yet. Click <strong>+ Report New Issue</strong> to get started.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2.5">
              {cases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openCase(c.id)}
                  className="flex w-full items-center justify-between rounded-2xl border border-orange-100 bg-white p-4 text-left hover:border-orange-300"
                >
                  <div>
                    <p className="text-sm font-bold text-stone-900">
                      {c.id} · {c.issue_type.replaceAll('_', ' ')}
                    </p>
                    <p className="text-xs text-stone-500">{c.location_text || 'No location'}</p>
                  </div>
                  <div className="text-right">
                    <span className="block text-xs font-bold uppercase text-orange-600">{c.status}</span>
                    <span className="block text-xs text-stone-500">{c.severity}</span>
                  </div>
                </button>
              ))}
            </div>

            {selected && <CaseDetailCard caseObj={selected} />}
          </div>
        )}
      </main>
    </div>
  )
}
