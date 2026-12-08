import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import * as api from './api'
import { useFilters } from './useFilters'
import { useLanguage } from '../context/LanguageContext'
import { DASH_I18N } from './format'
import FilterBar from './FilterBar'
import KpiStrip from './KpiStrip'
import MapPanel from './MapPanel'
import { AttentionQueue, HotspotList } from './AttentionQueue'
import AccountabilityRow from './AccountabilityRow'
import { AnalyticsRow, VoiceInsights } from './AnalyticsRow'
import { CaseTable, CaseDrawer } from './CaseExplorer'
import { DemoTools, SystemHealth } from './DemoTools'

export default function DashboardPage({ onDataChanged }) {
  const { filters, setFilter, clearFilters } = useFilters()
  const [view, setView] = useState('community') // 'community' | 'authority'
  const { lang, setLang } = useLanguage()
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [page, setPage] = useState(1)

  const [kpis, setKpis] = useState(null)
  const [kpiErr, setKpiErr] = useState('')
  const [clusters, setClusters] = useState([])
  const [mapReports, setMapReports] = useState([])
  const [mapLayers, setMapLayers] = useState(null)
  const [attention, setAttention] = useState(null)
  const [attErr, setAttErr] = useState('')
  const [sla, setSla] = useState(null)
  const [dispatch, setDispatch] = useState(null)
  const [timeseries, setTimeseries] = useState(null)
  const [breakdowns, setBreakdowns] = useState(null)
  const [wards, setWards] = useState(null)
  const [voice, setVoice] = useState(null)
  const [cases, setCases] = useState([])
  const [drawerDetail, setDrawerDetail] = useState(null)
  const [geoStatus, setGeoStatus] = useState(null)
  const [voiceStatus, setVoiceStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')

  const precision = view === 'community' ? 'public' : 'full'

  const loadAll = useCallback(async () => {
    setLoading(true)
    setKpiErr('')
    setAttErr('')

    const tasks = [
      api.fetchKpis(filters, view).then(setKpis).catch((e) => setKpiErr(e.message)),
      api.fetchClusters(filters, precision).then(setClusters).catch(() => {}),
      api.fetchMapReports(filters, precision).then((r) => setMapReports(r.reports || [])).catch(() => {}),
      api.fetchMapLayers().then(setMapLayers).catch(() => {}),
      api.fetchSla(filters).then(setSla).catch(() => {}),
      api.fetchDispatch(filters).then(setDispatch).catch(() => {}),
      api.fetchTimeseries(filters, 'day').then(setTimeseries).catch(() => {}),
      api.fetchBreakdowns(filters, view).then(setBreakdowns).catch(() => {}),
      api.fetchWards(filters, view).then(setWards).catch(() => {}),
      api.fetchVoice(filters).then(setVoice).catch(() => {}),
      api.fetchCases(filters, page, 15).then(setCases).catch(() => {}),
      api.fetchGeoStatus().then(setGeoStatus).catch(() => {}),
      api.fetchVoiceStatus().then(setVoiceStatus).catch(() => {}),
    ]

    if (view === 'authority') {
      tasks.push(
        api.fetchAttention(filters, view).then(setAttention).catch((e) => setAttErr(e.message))
      )
    } else {
      setAttention(null)
    }

    await Promise.all(tasks)
    setLoading(false)
  }, [filters, view, precision, page])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // Auto-refresh every 30s in Authority view
  useEffect(() => {
    if (view !== 'authority' || !autoRefresh) return
    const timer = setInterval(loadAll, 30000)
    return () => clearInterval(timer)
  }, [view, autoRefresh, loadAll])

  const openCase = async (id) => {
    try {
      const detail = await api.fetchCaseDetail(id)
      setDrawerDetail(detail)
    } catch {
      setToast('Could not load case details.')
    }
  }

  const handleMarkFixed = async (id) => {
    await api.markFixed(id)
    setToast(`Case ${id} marked fixed_claimed (awaiting resident verification).`)
    await loadAll()
    onDataChanged?.()
  }

  const handleRunFollowup = async () => {
    const res = await api.runFollowupNow()
    setToast(`Follow-up check complete: ${res.actions?.length || 0} escalations triggered.`)
    await loadAll()
    onDataChanged?.()
  }

  const handleFastForward = async (days) => {
    const res = await api.fastForwardClock(days)
    setToast(`Clock moved +${days}d (total +${res.offset_days}d). ${res.actions?.length || 0} cases escalated.`)
    await loadAll()
    onDataChanged?.()
  }

  const handleResetClock = async () => {
    await api.resetClock()
    setToast('Simulated clock reset to 0 days.')
    await loadAll()
  }

  const handleSeed = async () => {
    const res = await api.seedDemo()
    setToast(`Seeded ${res.cases} multilingual cases (+${res.clock_offset_days}d offset).`)
    await loadAll()
    onDataChanged?.()
  }

  const handleWipe = async () => {
    await api.wipeDemo()
    setToast('Database wiped clean.')
    await loadAll()
    onDataChanged?.()
  }

  const t = DASH_I18N[lang] || DASH_I18N.en

  return (
    <div className="space-y-5">
      {/* Top Role, Language & Refresh Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-white px-5 py-3 shadow-xs">
        <div className="flex items-center gap-1.5 rounded-full bg-[#fffaf3] p-1 border border-orange-100">
          {[
            { id: 'community', label: t.community },
            { id: 'authority', label: t.authority },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                view === tab.id ? 'bg-orange-600 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {view === 'authority' && (
            <button
              type="button"
              onClick={() => setAutoRefresh((a) => !a)}
              className="rounded-full border border-orange-200 bg-[#fffaf3] px-3 py-1 font-semibold text-stone-700"
            >
              Auto-refresh: {autoRefresh ? 'ON (30s)' : 'Paused'}
            </button>
          )}

          <div className="flex gap-1">
            {['en', 'te', 'hi'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase ${
                  lang === code ? 'bg-orange-600 text-white' : 'border border-orange-200 text-stone-700'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Global URL-Synced Filter Bar */}
      <FilterBar filters={filters} setFilter={setFilter} clearFilters={clearFilters} />

      {/* 9-Card KPI Strip */}
      <KpiStrip kpis={kpis} loading={loading} error={kpiErr} filters={filters} setFilter={setFilter} lang={lang} />

      {/* Primary Map + Right Rail (Attention Queue or Top Hotspots) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MapPanel
            clusters={clusters}
            reports={mapReports}
            layers={mapLayers}
            view={view}
            loading={loading}
            onSelectCase={openCase}
          />
        </div>
        <div className="lg:col-span-4">
          {view === 'authority' ? (
            <AttentionQueue
              data={attention}
              loading={loading}
              error={attErr}
              onOpenCase={openCase}
              onMarkFixed={handleMarkFixed}
              onRunFollowup={handleRunFollowup}
            />
          ) : (
            <HotspotList clusters={clusters} loading={loading} />
          )}
        </div>
      </div>

      {/* Accountability Row */}
      <AccountabilityRow sla={sla} dispatch={dispatch} loading={loading} lang={lang} />

      {/* Analytics & Voice Insights */}
      <AnalyticsRow timeseries={timeseries} breakdowns={breakdowns} wards={wards} lang={lang} />
      <VoiceInsights voice={voice} breakdowns={breakdowns} />

      {/* Case Explorer Table */}
      <CaseTable
        cases={cases}
        view={view}
        filters={filters}
        page={page}
        setPage={setPage}
        onSelectCase={openCase}
        lang={lang}
      />

      {/* Demo Tools (Time Machine + Seed/Wipe + WhatsApp Loop Triggers) */}
      <DemoTools
        simNow={kpis?.sim_now}
        onFastForward={handleFastForward}
        onReset={handleResetClock}
        onSeed={handleSeed}
        onWipe={handleWipe}
        onRunFollowup={handleRunFollowup}
        onSimOfficerFixed={async () => {
          const target = cases.find((c) => ['open', 'sent', 'escalated', 'reopened'].includes(c.status))
          if (!target) return setToast('No active case to mark fixed.')
          await axios.post('http://localhost:8000/webhook/whatsapp', {
            from_phone: '+919000000000',
            text: `FIXED ${target.id}`,
          })
          setToast(`Officer FIXED ${target.id} simulated — Resolution Truth poll sent!`)
          loadAll()
        }}
        onSimResidentRejected={async () => {
          const target = cases.find((c) => c.status === 'fixed_claimed') || cases[0]
          if (!target) return setToast('No case available to reject.')
          if (target.status !== 'fixed_claimed') {
            await axios.post(`http://localhost:8000/cases/${target.id}/mark-fixed`)
          }
          await axios.post('http://localhost:8000/webhook/whatsapp', {
            from_phone: '+919876543210',
            text: `VERIFY_NO_${target.id}`,
          })
          setToast(`Resident rejected ${target.id} — Reopened & Escalated L1!`)
          loadAll()
        }}
        toast={toast}
      />

      {/* System Health & Data Sources */}
      <SystemHealth geoStatus={geoStatus} voiceStatus={voiceStatus} dispatch={dispatch} />

      {/* Case Detail Drawer */}
      <CaseDrawer
        detail={drawerDetail}
        view={view}
        onClose={() => setDrawerDetail(null)}
        onMarkFixed={handleMarkFixed}
        onRunFollowup={handleRunFollowup}
      />
    </div>
  )
}
