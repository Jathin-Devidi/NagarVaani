import axios from 'axios'
import { API_BASE } from './config'

export { API_BASE }

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
})

export const intakeReport = (text) => api.post('/cases/intake', { text }).then((r) => r.data)
export const triageCase = (payload) => api.post('/cases/triage', payload).then((r) => r.data)
export const safetyCheck = (payload) => api.post('/cases/safety', payload).then((r) => r.data)
export const draftComplaint = (payload) => api.post('/cases/complaint', payload).then((r) => r.data)
export const autoCase = (payload) => api.post('/cases/auto', payload).then((r) => r.data)
export const createCase = (payload) => api.post('/cases', payload).then((r) => r.data)
export const listCases = () => api.get('/cases').then((r) => r.data)
export const getCase = (id) => api.get(`/cases/${id}`).then((r) => r.data)
export const markCaseFixed = (id) => api.post(`/cases/${id}/mark-fixed`).then((r) => r.data)
export const verifyCase = (id, fixed, note = '') =>
  api.post(`/cases/${id}/verify`, { fixed, note }).then((r) => r.data)
export const fastForward = (days) => api.post('/dev/fast-forward', { days }).then((r) => r.data)
export const resetClock = () => api.post('/dev/reset-clock').then((r) => r.data)
export const getClock = () => api.get('/dev/clock').then((r) => r.data)
export const resolveGeo = (lat, lng, issue_type = null) =>
  api.post('/geo/resolve', { lat, lng, issue_type }).then((r) => r.data)
export const getGeoStatus = () => api.get('/geo/status').then((r) => r.data)
export const getMapLayers = () => api.get('/map/layers').then((r) => r.data)
