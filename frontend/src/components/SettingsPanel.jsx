import { useState } from 'react'
import { useLanguage } from '../context/LanguageContext'

function Toggle({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-orange-100 bg-[#fffaf4] px-4 py-3 transition hover:border-orange-200">
      <div>
        <p className="text-sm font-semibold text-stone-900">{label}</p>
        {description && <p className="text-xs text-stone-500">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
          checked ? 'bg-orange-500' : 'bg-stone-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  )
}

export default function SettingsPanel({ user, busy, onSeed, onWipe, onLogout }) {
  const { t } = useLanguage()
  const [section, setSection] = useState('account')
  const [savedToast, setSavedToast] = useState('')
  const [confirmWipe, setConfirmWipe] = useState(false)

  const [prefs, setPrefs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nv_settings') || '{}')
    } catch {
      return {}
    }
  })

  const updatePref = (key, value) => {
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    try {
      localStorage.setItem('nv_settings', JSON.stringify(next))
    } catch {
      // ignore storage errors
    }
    setSavedToast('Preferences saved')
    setTimeout(() => setSavedToast(''), 2000)
  }

  const sections = [
    { id: 'account', label: 'Profile & Role' },
    { id: 'voice', label: 'Language & Voice' },
    { id: 'alerts', label: 'Notifications' },
    { id: 'data', label: 'Workspace & Data' },
  ]

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-[#fff5e9] to-white p-5 shadow-xs">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900">{t('settingsTitle')}</h2>
          <p className="text-xs text-stone-500">{t('settingsSubtitle')}</p>
        </div>
        {savedToast && (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700">
            ✓ {savedToast}
          </span>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Settings Nav */}
        <aside className="space-y-1 rounded-2xl border border-orange-100 bg-white p-3 shadow-xs lg:col-span-3 lg:self-start">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                section === s.id
                  ? 'bg-[#fdeee0] text-orange-700'
                  : 'text-stone-600 hover:bg-orange-50 hover:text-stone-900'
              }`}
            >
              <span>{s.label}</span>
              {section === s.id && <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />}
            </button>
          ))}
        </aside>

        {/* Right Settings Content */}
        <div className="space-y-4 rounded-2xl border border-orange-100 bg-white p-6 shadow-xs lg:col-span-9">
          {section === 'account' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-4 border-b border-orange-100 pb-5">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-600 text-xl font-extrabold text-white shadow-xs">
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-extrabold text-stone-900">{user?.name || 'Citizen User'}</h3>
                    <span className="rounded-full bg-[#fdeee0] px-2.5 py-0.5 text-[11px] font-bold uppercase text-orange-700">
                      {user?.role || 'citizen'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">{user?.email || 'No email on file'}</p>
                  {user?.department && (
                    <p className="mt-0.5 text-xs font-semibold text-orange-700">
                      Department: {user.department}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-orange-100 bg-[#fffaf4] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-stone-400">Account ID</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-stone-800">{user?.id || 'local-session'}</p>
                </div>
                <div className="rounded-xl border border-orange-100 bg-[#fffaf4] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-stone-400">Default Ward / City</p>
                  <p className="mt-1 text-sm font-semibold text-stone-800">Hyderabad (GHMC)</p>
                </div>
              </div>

              <div className="flex justify-end border-t border-orange-100 pt-4">
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Sign out of session
                </button>
              </div>
            </div>
          )}

          {section === 'voice' && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-stone-900">Language &amp; Voice Dictation</h3>
              <div className="rounded-xl border border-orange-100 bg-[#fffaf4] p-4">
                <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
                  Preferred Dictation Language
                </label>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[
                    { code: 'auto', label: 'Auto-Detect (Mixed)' },
                    { code: 'te', label: 'తెలుగు (Telugu)' },
                    { code: 'hi', label: 'हिन्दी (Hindi)' },
                    { code: 'en', label: 'English (India)' },
                  ].map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => updatePref('dictationLang', l.code)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        (prefs.dictationLang || 'auto') === l.code
                          ? 'bg-orange-600 text-white'
                          : 'border border-orange-200 bg-white text-stone-700 hover:bg-orange-50'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <Toggle
                checked={!!prefs.storeTranscript}
                onChange={(v) => updatePref('storeTranscript', v)}
                label="Save transcript text by default"
                description="Raw audio is never saved. Enable this only if you want transcript text attached to new cases."
              />
              <Toggle
                checked={prefs.autoSafetyBanner !== false}
                onChange={(v) => updatePref('autoSafetyBanner', v)}
                label="Immediate 112 emergency banner"
                description="Show urgent call-112 warning immediately when life-safety hazards are spoken."
              />
            </div>
          )}

          {section === 'alerts' && (
            <div className="space-y-3">
              <h3 className="text-base font-extrabold text-stone-900">Notification Preferences</h3>
              <Toggle
                checked={prefs.alertUrgent !== false}
                onChange={(v) => updatePref('alertUrgent', v)}
                label="Urgent & SLA breach alerts"
                description="Notify when high-severity clusters exceed municipal response deadlines."
              />
              <Toggle
                checked={prefs.alertVerify !== false}
                onChange={(v) => updatePref('alertVerify', v)}
                label="Resolution verification prompts"
                description="Ask residents to confirm whether department-marked fixes actually hold."
              />
              <Toggle
                checked={!!prefs.alertWardDigest}
                onChange={(v) => updatePref('alertWardDigest', v)}
                label="Daily ward summary"
                description="Compact digest of open clusters and reopened cases in your ward."
              />
            </div>
          )}

          {section === 'data' && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-stone-900">Workspace &amp; Demo Data</h3>
              <p className="text-xs text-stone-600">
                Populate realistic Hyderabad civic clusters for demonstrations, or reset the local SQLite database.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSeed}
                  disabled={busy}
                  className="rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-orange-700 disabled:opacity-50"
                >
                  {busy ? 'Working…' : 'Load Demo Data'}
                </button>
                {!confirmWipe ? (
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(true)}
                    disabled={busy}
                    className="rounded-xl border border-orange-200 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-orange-50"
                  >
                    Clear Database…
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5">
                    <span className="text-xs font-semibold text-red-700">Confirm reset?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmWipe(false)
                        onWipe()
                      }}
                      className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700"
                    >
                      Yes, Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-white"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
