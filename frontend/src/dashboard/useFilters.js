import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

const FILTER_KEYS = ['from', 'to', 'ward', 'zone', 'issue_type', 'severity', 'status', 'language', 'source']

export function useFilters() {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters = useMemo(() => {
    const out = {}
    for (const k of FILTER_KEYS) {
      const v = searchParams.get(k)
      if (v) out[k] = v
    }
    return out
  }, [searchParams])

  const setFilter = useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams)
      if (value) next.set(key, value)
      else next.delete(key)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    for (const k of FILTER_KEYS) next.delete(k)
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  return { filters, setFilter, clearFilters }
}
