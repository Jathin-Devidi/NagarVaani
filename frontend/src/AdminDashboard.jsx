import { useEffect, useState } from 'react'
import axios from 'axios'
import DashboardNavbar from './components/DashboardNavbar'
import { API_BASE as API } from './config'

export default function AdminDashboard() {
  const [cases, setCases] = useState([])
  const [users, setUsers] = useState([])
  const [metrics, setMetrics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [cRes, uRes, mRes] = await Promise.all([
        axios.get(`${API}/cases`),
        axios.get(`${API}/admin/users`),
        axios.get(`${API}/metrics`),
      ])
      setCases(cRes.data)
      setUsers(uRes.data)
      setMetrics(mRes.data)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not load admin data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const assignDept = async (caseId, department_en) => {
    setMsg('')
    try {
      await axios.post(`${API}/admin/cases/${caseId}/assign`, { department_en })
      setMsg(`Assigned ${caseId} to ${department_en}.`)
      await load()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Assignment failed.')
    }
  }

  const updateRole = async (userId, role) => {
    setMsg('')
    try {
      await axios.patch(`${API}/admin/users/${userId}/role`, { role })
      setMsg(`Updated user ${userId} to ${role}.`)
      await load()
    } catch (err) {
      setError(err?.response?.data?.detail || 'Role update failed.')
    }
  }

  const runEscalations = async () => {
    setMsg('')
    try {
      const { data } = await axios.post(`${API}/dev/fast-forward`, { days: 2 })
      setMsg(`Escalation check ran (+2d). Actions taken: ${data.actions.length}.`)
      await load()
    } catch {
      setError('Could not run escalation check.')
    }
  }

  return (
    <div className="min-h-screen bg-[#fdf8f2] text-stone-900">
      <DashboardNavbar urgentCount={metrics?.urgent_open || 0} />
      <main className="mx-auto max-w-6xl space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white p-5">
          <div>
            <h1 className="text-2xl font-extrabold text-stone-900">Administrator Console</h1>
            <p className="text-sm text-stone-600">
              Manage all civic complaints, department assignments, escalations, and users.
            </p>
          </div>
          <button
            type="button"
            onClick={runEscalations}
            className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
          >
            Run SLA Escalation (+2d)
          </button>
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

        {metrics && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Total Reports</p>
              <p className="text-2xl font-extrabold">{metrics.reports}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Unique Spots</p>
              <p className="text-2xl font-extrabold">{metrics.problems}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Escalated</p>
              <p className="text-2xl font-extrabold text-orange-600">{metrics.escalated_reports}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Verified Fixes</p>
              <p className="text-2xl font-extrabold text-emerald-600">{metrics.fixed_confirmed}</p>
            </div>
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading admin console…</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* All Complaints */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
              <h2 className="text-base font-bold text-slate-900">All Complaints ({cases.length})</h2>
              <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                {cases.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {c.id} · {c.issue_type.replaceAll('_', ' ')}
                      </p>
                      <p className="text-slate-500">{c.location_text || 'No location'}</p>
                      <p className="mt-0.5 font-semibold uppercase text-orange-600">
                        {c.status} · {c.severity}
                      </p>
                    </div>
                    <select
                      aria-label={`Assign department for ${c.id}`}
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) assignDept(c.id, e.target.value)
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                    >
                      <option value="" disabled>Assign dept…</option>
                      <option value="GHMC">GHMC</option>
                      <option value="HMWSSB">HMWSSB</option>
                      <option value="GHMC Roads">GHMC Roads</option>
                    </select>
                  </div>
                ))}
              </div>
            </section>

            {/* User Management */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
              <h2 className="text-base font-bold text-slate-900">Users ({users.length})</h2>
              <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{u.name}</p>
                      <p className="truncate text-slate-500">{u.email}</p>
                    </div>
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      onChange={(e) => updateRole(u.id, e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      <option value="citizen">Citizen</option>
                      <option value="officer">Officer</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
