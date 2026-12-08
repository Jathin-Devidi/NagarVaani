import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, getHomeRouteForRole } from './context/AuthContext'
import NagarVaaniLogo from './components/NagarVaaniLogo'

function Logo({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto flex items-center justify-center"
    >
      <NagarVaaniLogo />
    </button>
  )
}

function passwordScore(pw) {
  let score = 0
  if (pw.length >= 8) score++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++
  if (/\d/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  return score
}

export default function AuthScreen({ initialMode = 'login' }) {
  const { user, login, register, verifyOtp, resendOtp, forgotPassword, resetPassword } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const requestedFrom = location.state?.from

  const [mode, setMode] = useState(initialMode) // 'login' | 'register' | 'forgot'
  const [regStep, setRegStep] = useState(1) // 1 | 2 | 3

  // Login state
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)

  // Register state
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [role, setRole] = useState('citizen')
  const [department, setDepartment] = useState('GHMC Sewerage')
  const [otp, setOtp] = useState('')
  const [devOtpHint, setDevOtpHint] = useState('')
  const [cooldown, setCooldown] = useState(0)

  // Forgot password state
  const [forgotStep, setForgotStep] = useState(1) // 1 | 2 | 3
  const [newPassword, setNewPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    setMode(initialMode)
    setError('')
    setInfo('')
  }, [initialMode])

  useEffect(() => {
    if (user && regStep !== 3) {
      navigate(requestedFrom || getHomeRouteForRole(user.role), { replace: true })
    }
  }, [user, regStep, requestedFrom, navigate])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    if (!identifier.trim()) {
      setError('Enter your email address or mobile number.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }
    setLoading(true)
    try {
      const authed = await login({ identifier: identifier.trim(), password, rememberMe })
      navigate(requestedFrom || getHomeRouteForRole(authed.role), { replace: true })
    } catch (err) {
      setError(err?.response?.data?.detail || 'Invalid email/mobile or password.')
    } finally {
      setLoading(false)
    }
  }

  const handleRegisterStep1 = async (e) => {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address.')
      return
    }
    if (mobile.trim() && mobile.trim().length < 10) {
      setError('Please enter a valid 10-digit mobile number.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPw) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        password,
        role,
        department: role === 'officer' ? department : '',
      })
      setDevOtpHint(res.dev_otp || '')
      setCooldown(25)
      setRegStep(2)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not create account.')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e) => {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Enter the 6-digit verification code.')
      return
    }
    setLoading(true)
    try {
      const authed = await verifyOtp({
        identifier: email.trim(),
        code: otp.trim(),
        rememberMe: true,
      })
      setRegStep(3)
      setTimeout(() => {
        navigate(requestedFrom || getHomeRouteForRole(authed.role), { replace: true })
      }, 1200)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Invalid or expired OTP.')
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async (purpose) => {
    if (cooldown > 0) return
    setError('')
    try {
      const res = await resendOtp({
        identifier: mode === 'register' ? email.trim() : identifier.trim(),
        purpose,
      })
      setDevOtpHint(res.dev_otp || '')
      setCooldown(25)
      setInfo('A new OTP has been sent.')
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not resend OTP.')
    }
  }

  const handleForgotStep1 = async (e) => {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!identifier.trim()) {
      setError('Enter your registered email or mobile number.')
      return
    }
    setLoading(true)
    try {
      const res = await forgotPassword(identifier.trim())
      setDevOtpHint(res.dev_otp || '')
      setCooldown(25)
      setForgotStep(2)
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not find an account with that email/mobile.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotStep2 = async (e) => {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Enter the 6-digit OTP.')
      return
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    setLoading(true)
    try {
      await resetPassword({
        identifier: identifier.trim(),
        code: otp.trim(),
        newPassword,
      })
      setForgotStep(3)
      setInfo('Password updated! You can now sign in.')
    } catch (err) {
      setError(err?.response?.data?.detail || 'Could not reset password.')
    } finally {
      setLoading(false)
    }
  }

  const pwScore = passwordScore(password)
  const pwLabels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong']
  const pwColors = ['bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-orange-400', 'bg-emerald-500']

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#fdf8f2] px-4 py-10 text-stone-900">
      <div className="w-full max-w-md space-y-6">
        <Logo onClick={() => navigate('/')} />

        {/* Main Card */}
        <div className="rounded-2xl border border-orange-100 bg-white p-7 shadow-sm">
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                Sign in to NagarVaani
              </h1>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-stone-700">
                  Email address or mobile number
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or 9876543210"
                  className="w-full rounded-xl border border-orange-200 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot')
                      setForgotStep(1)
                      setOtp('')
                      setError('')
                      setInfo('')
                    }}
                    className="text-xs font-semibold text-orange-600 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-orange-200 px-3.5 py-2.5 pr-16 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-500 hover:text-stone-800"
                  >
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-orange-300 text-orange-600"
                />
                Keep me signed in (Remember me)
              </label>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-orange-700 disabled:opacity-60"
              >
                {loading && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                )}
                {loading ? 'Signing in…' : 'Sign In'}
              </button>

              <p className="text-[11px] leading-relaxed text-stone-500">
                By continuing, you agree to NagarVaani’s Civic Reporting Guidelines and Privacy Notice.
              </p>
            </form>
          )}

          {mode === 'register' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span className={regStep >= 1 ? 'text-orange-600' : ''}>1. Account</span>
                <span>→</span>
                <span className={regStep >= 2 ? 'text-orange-600' : ''}>2. Verify OTP</span>
                <span>→</span>
                <span className={regStep >= 3 ? 'text-emerald-600' : ''}>3. Done</span>
              </div>

              {regStep === 1 && (
                <form onSubmit={handleRegisterStep1} className="space-y-3.5">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Create your account
                  </h1>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Full name</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="First and last name"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Email address</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Mobile number</label>
                      <input
                        type="tel"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700">Account type</label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                      >
                        <option value="citizen">Citizen</option>
                        <option value="officer">Department Officer</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </div>
                    {role === 'officer' && (
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700">Department</label>
                        <select
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                        >
                          <option value="GHMC">GHMC</option>
                          <option value="HMWSSB">HMWSSB (Water &amp; Sewerage)</option>
                          <option value="GHMC Roads">GHMC Roads</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Password</label>
                    <div className="relative">
                      <input
                        type={showPw ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-16 text-sm focus:border-orange-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500"
                      >
                        {showPw ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {password && (
                      <div className="space-y-1 pt-1">
                        <div className="flex h-1.5 gap-1 overflow-hidden rounded-full bg-slate-100">
                          {[0, 1, 2, 3].map((idx) => (
                            <span
                              key={idx}
                              className={`flex-1 rounded-full ${
                                idx < pwScore ? pwColors[pwScore] : 'bg-slate-200'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Strength: <span className="font-semibold">{pwLabels[pwScore]}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Confirm password</label>
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                  >
                    {loading ? 'Creating account…' : 'Continue'}
                  </button>
                </form>
              )}

              {regStep === 2 && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <h1 className="text-2xl font-bold text-slate-900">Verify your account</h1>
                  <p className="text-xs text-slate-600">
                    Enter the 6-digit OTP sent to <span className="font-semibold">{email}</span>.
                  </p>

                  {devOtpHint && (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs text-orange-800">
                      Demo OTP code: <strong className="tracking-widest">{devOtpHint}</strong>
                    </div>
                  )}

                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-lg font-bold tracking-[0.4em] focus:border-orange-500 focus:outline-none"
                  />

                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}
                  {info && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
                      {info}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                  >
                    {loading ? 'Verifying…' : 'Verify & Create Account'}
                  </button>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={cooldown > 0}
                      onClick={() => handleResend('register')}
                      className="font-semibold text-orange-600 hover:underline disabled:text-slate-400"
                    >
                      {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegStep(1)}
                      className="text-slate-500 hover:underline"
                    >
                      Edit details
                    </button>
                  </div>
                </form>
              )}

              {regStep === 3 && (
                <div className="space-y-3 py-4 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-600">
                    ✓
                  </span>
                  <h2 className="text-xl font-bold text-slate-900">Account Created!</h2>
                  <p className="text-sm text-slate-600">
                    Redirecting you to your dashboard…
                  </p>
                </div>
              )}
            </div>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-900">Password assistance</h1>

              {forgotStep === 1 && (
                <form onSubmit={handleForgotStep1} className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Enter the email address or mobile number associated with your NagarVaani account.
                  </p>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or 9876543210"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                  >
                    {loading ? 'Sending OTP…' : 'Continue'}
                  </button>
                </form>
              )}

              {forgotStep === 2 && (
                <form onSubmit={handleForgotStep2} className="space-y-3.5">
                  {devOtpHint && (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs text-orange-800">
                      Demo reset OTP: <strong className="tracking-widest">{devOtpHint}</strong>
                    </div>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                  {error && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                      {error}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                  >
                    {loading ? 'Resetting…' : 'Reset Password'}
                  </button>
                  <button
                    type="button"
                    disabled={cooldown > 0}
                    onClick={() => handleResend('reset')}
                    className="text-xs font-semibold text-orange-600 hover:underline disabled:text-slate-400"
                  >
                    {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
                  </button>
                </form>
              )}

              {forgotStep === 3 && (
                <div className="space-y-3 text-center">
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                    {info}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setError('')
                      setInfo('')
                    }}
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
                  >
                    Sign in now
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError('')
                  setInfo('')
                }}
                className="block w-full text-center text-xs font-semibold text-orange-600 hover:underline"
              >
                ← Back to Sign in
              </button>
            </div>
          )}
        </div>

        {/* Amazon-inspired bottom divider & switch */}
        {mode === 'login' ? (
          <div className="space-y-3 text-center">
            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-slate-200" />
              <span className="shrink-0 bg-white px-3 text-xs text-slate-500">
                New to NagarVaani?
              </span>
              <span className="h-px w-full bg-slate-200" />
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setRegStep(1)
                setError('')
                setInfo('')
              }}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              Create your NagarVaani account
            </button>
          </div>
        ) : mode === 'register' && regStep < 3 ? (
          <p className="text-center text-xs text-slate-600">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError('')
              }}
              className="font-semibold text-orange-600 hover:underline"
            >
              Sign in
            </button>
          </p>
        ) : null}

        <div className="text-center">
          <Link to="/" className="text-xs font-medium text-slate-500 hover:text-orange-600">
            ← Back to Home
          </Link>
        </div>
      </div>
    </div>
  )
}
