import { Navigate, useLocation, Link } from 'react-router-dom'
import { useAuth, getHomeRouteForRole } from '../context/AuthContext'

export default function ProtectedRoute({ children, roles }) {
  const { user, authReady } = useAuth()
  const location = useLocation()

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdf8f2] text-stone-600">
        Restoring your session…
      </div>
    )
  }

  if (!user) {
    const from = `${location.pathname}${location.search}`
    return <Navigate to="/login" replace state={{ from }} />
  }

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    const home = getHomeRouteForRole(user.role)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdf8f2] p-6 text-stone-900">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-200 bg-white p-7 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl text-red-600">
            🔒
          </span>
          <h1 className="text-xl font-extrabold text-stone-900">Access Denied</h1>
          <p className="text-sm text-stone-600">
            Your account role (<span className="font-semibold capitalize">{user.role}</span>) does not have permission to view this page.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              to={home}
              className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              Go to my dashboard
            </Link>
            <Link
              to="/"
              className="rounded-xl border border-orange-200 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-orange-50"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return children
}
