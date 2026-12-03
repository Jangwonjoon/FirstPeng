import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ForecastSnapshot, ForecastTrend } from './forecast-types'
import { isForecastTrend, parseForecast } from './forecast-validation'
import { useRefreshingSnapshot } from './useRefreshingSnapshot'

const savedKey = 'firstpeng.forecast.v1'
const day = 86_400_000

interface ForecastState {
  snapshot?: ForecastSnapshot
  refreshing: boolean
  failed: boolean
  refresh: () => Promise<void>
  findTrend: (id: string) => ForecastTrend | undefined
  isArchived: (id: string) => boolean
}

const Context = createContext<ForecastState | null>(null)

function readRecentForecast() {
  try {
    const saved = parseForecast(JSON.parse(localStorage.getItem(savedKey) ?? 'null'))
    if (saved?.status === 'ready' && Date.now() - Date.parse(saved.generatedAt) < day) return saved
  } catch { /* Storage is optional. */ }
}

function reconcile(previous: ForecastSnapshot | undefined, incoming: ForecastSnapshot) {
  if (previous?.status === 'ready') {
    if (incoming.status === 'unavailable') return { ...previous, stale: true as const }
    if (Date.parse(previous.generatedAt) > Date.parse(incoming.generatedAt)) return previous
  }
  return incoming
}

export function ForecastProvider({ children, enabled }: {children: ReactNode; enabled: boolean}) {
  const [initial] = useState(readRecentForecast)
  const feed = useRefreshingSnapshot('/api/forecast', parseForecast, reconcile, 15 * 60_000, enabled)
  const { snapshot: incoming, failed, refreshing, refresh } = feed
  const snapshot = useMemo(() => {
    if (!incoming && initial) return { ...initial, stale: true as const }
    return incoming ? reconcile(initial, incoming) : undefined
  }, [initial, incoming])
  const recent = useRef(new Map<string, {trend: ForecastTrend; at: number}>())
  const indexed = useMemo(() => new Map(snapshot?.trends.map(t => [t.id, t])), [snapshot])

  useEffect(() => {
    if (!snapshot || snapshot.status !== 'ready' || snapshot.stale) return
    const stored = recent.current
    const at = Date.parse(snapshot.generatedAt)
    for (const trend of snapshot.trends) stored.set(trend.id, { trend, at })
    for (const [id, entry] of stored) {
      if (entry.at < at - 7 * day || stored.size > 512) stored.delete(id)
    }
    try { localStorage.setItem(savedKey, JSON.stringify(snapshot)) } catch { /* Keep the current visit usable. */ }
  }, [snapshot])

  const value = useMemo<ForecastState>(() => ({
    snapshot, refreshing, failed, refresh,
    findTrend: id => indexed.get(id) ?? recent.current.get(id)?.trend,
    isArchived: id => !indexed.has(id) && recent.current.has(id),
  }), [snapshot, refreshing, failed, refresh, indexed])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useForecast() {
  const value = useContext(Context)
  if (!value) throw new Error('ForecastProvider is required')
  return value
}

interface HistoricalRecord {id: string; trend?: ForecastTrend; failed: boolean}

export function useForecastRecord(id: string | undefined) {
  const feed = useForecast()
  const current = id ? feed.findTrend(id) : undefined
  const historyId = !current && id && /^web-[a-f0-9]{16}$/.test(id) ? id : undefined
  const [history, setHistory] = useState<HistoricalRecord>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!historyId) return
    const abort = new AbortController()
    async function load(key: string) {
      try {
        const response = await fetch('/api/forecast-record?id=' + encodeURIComponent(key), {signal: abort.signal})
        if (response.status === 404) {
          if (!abort.signal.aborted) setHistory({id:key, failed:false})
          return
        }
        if (!response.ok) throw new Error('Could not load record')
        const data = await response.json()
        if (!isForecastTrend(data?.trend) || data.trend.id !== key) throw new Error('Invalid record')
        if (!abort.signal.aborted) setHistory({id:key, trend:data.trend, failed:false})
      } catch {
        if (!abort.signal.aborted) setHistory({id:key, failed:true})
      }
    }
    void load(historyId)
    return () => abort.abort()
  }, [historyId, attempt])

  const refresh = useCallback(async () => {
    setAttempt(a => a + 1)
    await feed.refresh()
  }, [feed.refresh])
  const record = history?.id === id ? history : undefined
  const trend = current ?? record?.trend
  return {
    trend, refresh,
    archived: current ? feed.isArchived(current.id) : Boolean(record?.trend),
    loading: !trend && ((!feed.snapshot && feed.refreshing) || Boolean(historyId && !record)),
    failed: !trend && (feed.failed || feed.snapshot?.status === 'unavailable' || Boolean(record?.failed)),
  }
}
