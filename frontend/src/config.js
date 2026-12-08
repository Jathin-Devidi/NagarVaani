const raw = (import.meta.env.VITE_API_BASE || 'http://localhost:8000').trim().replace(/\/+$/, '')
export const API_BASE = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`

const rawWs = (import.meta.env.VITE_WS_BASE || '').trim().replace(/\/+$/, '')
export const WS_BASE = rawWs
  ? (/^wss?:\/\//i.test(rawWs) ? rawWs : `wss://${rawWs}`)
  : API_BASE.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://')
