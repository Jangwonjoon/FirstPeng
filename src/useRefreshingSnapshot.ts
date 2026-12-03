import { useCallback, useEffect, useRef, useState } from 'react'

const refreshIntervalMs = 15 * 60 * 1000

export function useRefreshingSnapshot<T>(
  path: string,
  parse: (value: unknown) => T | undefined,
  reconcile: (previous: T | undefined, incoming: T) => T,
  intervalMs = refreshIntervalMs,
  enabled = true,
) {
  const [snapshot, setSnapshot] = useState<T>()
  const [refreshing, setRefreshing] = useState(true)
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | undefined>(undefined)

  const refresh = useCallback(async () => {
    if (request.current) return

    const controller = new AbortController()
    request.current = controller
    setRefreshing(true)
    try {
      const response = await fetch(path, { signal: controller.signal })
      if (!response.ok) throw new Error('Feed request failed')
      const next = parse(await response.json())
      if (!next) throw new Error('Feed response was invalid')
      if (!controller.signal.aborted) {
        setSnapshot((previous) => reconcile(previous, next))
        setFailed(false)
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      if (request.current === controller) {
        request.current = undefined
        setRefreshing(false)
      }
    }
  }, [path, parse, reconcile])

  useEffect(() => {
    if (!enabled) return
    function refreshIfVisible() {
      if (document.visibilityState !== 'hidden') void refresh()
    }

    refreshIfVisible()
    const interval = window.setInterval(refreshIfVisible, intervalMs)
    document.addEventListener('visibilitychange', refreshIfVisible)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      request.current?.abort()
      request.current = undefined
    }
  }, [enabled, intervalMs, refresh])

  return { snapshot, refreshing, failed, refresh }
}
