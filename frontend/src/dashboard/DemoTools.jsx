import { useState } from 'react'

export function DemoTools({ simNow, onFastForward, onReset, onSeed, onWipe, onRunFollowup, onSimOfficerFixed, onSimResidentRejected, toast }) {
  const [open, setOpen] = useState(false)

  return (
    <section className="rounded-2xl border border-orange-200 bg-[#fffaf3] p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-[#fdeee0] px-2.5 py-0.5 font-bold uppercase text-orange-800">
            Demo tools
          </span>
          <span className="font-medium text-stone-600">
            Simulated clock: {simNow ? simNow.replace('T', ' ') : 'live'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-xs font-semibold text-orange-700 underline"
        >
          {open ? 'Hide demo controls' : 'Open demo controls'}
        </button>
      </div>

      {toast && (
        <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
          {toast}
        </p>
      )}

      {open && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {[1, 2, 3].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onFastForward(d)}
              className="rounded-full bg-orange-600 px-3.5 py-1.5 font-semibold text-white hover:bg-orange-700"
            >
              +{d} day{d > 1 ? 's' : ''}
            </button>
          ))}
          <button type="button" onClick={onReset} className="rounded-full border border-orange-200 bg-white px-3.5 py-1.5 font-semibold text-stone-700">
            Reset clock
          </button>
          <button type="button" onClick={onRunFollowup} className="rounded-full border border-orange-200 bg-[#fdeee0] px-3.5 py-1.5 font-semibold text-orange-800">
            Run follow-up now
          </button>
          {onSimOfficerFixed && (
            <button type="button" onClick={onSimOfficerFixed} className="rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 font-semibold text-teal-800">
              Simulate Officer Claimed Fixed
            </button>
          )}
          {onSimResidentRejected && (
            <button type="button" onClick={onSimResidentRejected} className="rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 font-semibold text-amber-800">
              Simulate Resident Rejected
            </button>
          )}
          <button type="button" onClick={onSeed} className="rounded-full border border-orange-200 bg-white px-3.5 py-1.5 font-semibold text-stone-700">
            Seed demo data
          </button>
          <button type="button" onClick={onWipe} className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 font-semibold text-red-700">
            Wipe DB
          </button>
        </div>
      )}
    </section>
  )
}

export function SystemHealth({ geoStatus, voiceStatus, dispatch }) {
  const isDryRun = (dispatch?.email_mode || 'dry_run') === 'dry_run'

  return (
    <footer className="rounded-2xl border border-orange-100 bg-white p-5 text-xs text-stone-600 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <h3 className="text-sm font-bold text-stone-900">Data Sources &amp; System Health</h3>
        {isDryRun && (
          <span className="rounded-full border border-amber-300 bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase text-amber-800">
            DRY RUN: no real emails are sent
          </span>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#fffaf3] p-3">
          <p className="font-bold text-stone-800">Reference Datasets</p>
          <p>
            Boundaries: {geoStatus?.boundaries?.loaded ? `${geoStatus.boundaries.count} wards (${geoStatus.boundaries.boundary_version})` : 'Not loaded (unknown fallback)'}
          </p>
          <p className="mt-1 text-[11px] text-amber-700">
            Note: GHMC ward count transitioning 150 → 300.
          </p>
        </div>
        <div className="rounded-xl bg-[#fffaf3] p-3">
          <p className="font-bold text-stone-800">Live Services</p>
          <p>Weather: {geoStatus?.services?.weather || 'Open-Meteo'}</p>
          <p>Geocoder: {geoStatus?.services?.geocode || 'Nominatim'}</p>
        </div>
        <div className="rounded-xl bg-[#fffaf3] p-3">
          <p className="font-bold text-stone-800">Voice &amp; Dispatch</p>
          <p>Voice mode: {voiceStatus?.mode || 'Browser WebSpeech + Fallback'}</p>
          <p>Email mode: {dispatch?.email_mode || 'dry_run'}</p>
        </div>
      </div>
    </footer>
  )
}
