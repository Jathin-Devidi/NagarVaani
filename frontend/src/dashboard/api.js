import axios from 'axios'
import { API_BASE } from '../config'

export { API_BASE }
const client = axios.create({ baseURL: API_BASE, withCredentials: true })

export function buildParams(filters = {}, extra = {}) {
  const params = {}
  for (const [k, v] of Object.entries({ ...filters, ...extra })) {
    if (v !== undefined && v !== null && v !== '') params[k] = v
  }
  return params
}

export const fetchKpis = (filters, view) =>
  client.get('/dashboard/kpis', { params: buildParams(filters, { view }) }).then((r) => r.data)

export const fetchTimeseries = (filters, bucket = 'day') =>
  client.get('/dashboard/timeseries', { params: buildParams(filters, { bucket }) }).then((r) => r.data)

export const fetchBreakdowns = (filters, view) =>
  client.get('/dashboard/breakdowns', { params: buildParams(filters, { view }) }).then((r) => r.data)

export const fetchWards = (filters, view) =>
  client.get('/dashboard/wards', { params: buildParams(filters, { view }) }).then((r) => r.data)

export const fetchSla = (filters) =>
  client.get('/dashboard/sla', { params: buildParams(filters) }).then((r) => r.data)

export const fetchAttention = (filters, view) =>
  client.get('/dashboard/attention', { params: buildParams(filters, { view }) }).then((r) => r.data)

export const fetchVoice = (filters) =>
  client.get('/dashboard/voice', { params: buildParams(filters) }).then((r) => r.data)

export const fetchDispatch = (filters) =>
  client.get('/dashboard/dispatch', { params: buildParams(filters) }).then((r) => r.data)

export const fetchClusters = (filters, precision) =>
  client.get('/map/clusters', { params: buildParams(filters, { precision }) }).then((r) => r.data)

export const fetchMapReports = (filters, precision) =>
  client.get('/map/reports', { params: buildParams(filters, { precision }) }).then((r) => r.data)

export const fetchMapLayers = () => client.get('/map/layers').then((r) => r.data)
export const fetchGeoStatus = () => client.get('/geo/status').then((r) => r.data)
export const fetchVoiceStatus = () => client.get('/voice/status').then((r) => r.data)

export const fetchCases = (filters, page = 1, pageSize = 15, sort = 'created_at', order = 'desc') =>
  client
    .get('/cases', { params: buildParams(filters, { page, page_size: pageSize, sort, order }) })
    .then((r) => r.data)

export const fetchCaseDetail = (id) => client.get(`/cases/${id}`).then((r) => r.data)
export const markFixed = (id) => client.post(`/cases/${id}/mark-fixed`).then((r) => r.data)
export const runFollowupNow = () => client.post('/cases/followup/run').then((r) => r.data)
export const fastForwardClock = (days) => client.post('/dev/fast-forward', { days }).then((r) => r.data)
export const resetClock = () => client.post('/dev/reset-clock').then((r) => r.data)
export const seedDemo = () => client.post('/dev/seed').then((r) => r.data)
export const wipeDemo = () => client.post('/dev/wipe').then((r) => r.data)

export function exportCsvUrl(filters, view) {
  const qs = new URLSearchParams(buildParams(filters, { view })).toString()
  return `${API_BASE}/dashboard/export.csv?${qs}`
}
