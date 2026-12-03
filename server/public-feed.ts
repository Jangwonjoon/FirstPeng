import { getSharedValue, setSharedValue } from './forecast-cache.js'

const defaultRefreshSeconds = 15 * 60
const maxStaleMilliseconds = 24 * 60 * 60 * 1_000

interface PublicFeedOptions<T> {
  load: () => Promise<T>
  unavailable: () => T
  isUsable: (snapshot: T) => boolean
  asStale: (snapshot: T) => T
  now?: () => number
  refreshSeconds?: number
  unavailableRefreshSeconds?: number
  statusCode?: (snapshot: T) => number
  sharedKey?: string
}

interface CachedSnapshot<T> {
  snapshot: T
  expiresAt: number
}

export function createPublicFeed<T>({
  load, unavailable, isUsable, asStale, now = Date.now, refreshSeconds = defaultRefreshSeconds,
  unavailableRefreshSeconds = refreshSeconds, statusCode, sharedKey,
}: PublicFeedOptions<T>) {
  let current: CachedSnapshot<T> | undefined
  let lastGood: CachedSnapshot<T> | undefined
  let inFlight: Promise<CachedSnapshot<T>> | undefined

  async function readShared(key: string | undefined) {
    if (!key) return undefined
    const stored = await getSharedValue<CachedSnapshot<T>>(key).catch(() => undefined)
    return stored && stored.expiresAt > now() ? stored : undefined
  }

  async function writeShared(key: string | undefined, cached: CachedSnapshot<T>) {
    if (!key) return
    const ttl = Math.max(1, Math.ceil((cached.expiresAt - now()) / 1_000))
    await setSharedValue(key, cached, ttl).catch(() => {})
  }

  async function refresh() {
    const shared = await readShared(sharedKey)
    if (shared) {
      current = shared
      return shared
    }

    let snapshot: T = await Promise.resolve().then(load).catch(unavailable)
    const loadedAt = now()
    const usable = isUsable(snapshot)
    const refreshInterval = usable ? refreshSeconds : unavailableRefreshSeconds
    let expiresAt = loadedAt + refreshInterval * 1_000

    const lastGoodKey = sharedKey ? `${sharedKey}:last-good` : undefined
    if (usable) {
      lastGood = { snapshot, expiresAt: loadedAt + maxStaleMilliseconds }
    } else {
      if (!lastGood || lastGood.expiresAt <= loadedAt) lastGood = await readShared(lastGoodKey)
      if (lastGood && lastGood.expiresAt > loadedAt) {
        snapshot = asStale(lastGood.snapshot)
        expiresAt = Math.min(expiresAt, lastGood.expiresAt)
      }
    }

    current = { snapshot, expiresAt }
    await Promise.all([
      writeShared(sharedKey, current),
      usable && lastGood ? writeShared(lastGoodKey, lastGood) : undefined,
    ])
    return current
  }

  function readCached() {
    if (current && current.expiresAt > now()) return current
    inFlight ??= refresh().finally(() => { inFlight = undefined })
    return inFlight
  }

  async function servePublicFeed(request: Request) {
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, {
        status: 405,
        headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
      })
    }

    const url = new URL(request.url)
    if (url.search || url.href.endsWith('?')) {
      return Response.json({ error: 'Query parameters are not supported' }, {
        status: 400,
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    const { snapshot, expiresAt } = await readCached()
    const ttl = Math.max(1, Math.floor((expiresAt - now()) / 1_000))
    const status = statusCode?.(snapshot) ?? 200
    return Response.json(snapshot, {
      status,
      headers: status === 200 ? {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'Vercel-CDN-Cache-Control': `public, s-maxage=${ttl}`,
      } : { 'Cache-Control': 'no-store' },
    })
  }

  return Object.assign(servePublicFeed, {
    async getSnapshot() { return (await readCached()).snapshot },
  })
}
