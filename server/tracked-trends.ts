import { env } from 'node:process'
import { findTrackedTrend, type TrackedTrend } from '../src/tracked-trend-catalog.js'
import type { TrackedTrendSnapshot } from '../src/tracked-trend-types.js'
import { fetchNaverSearchTrends } from './naver.js'
import { createPublicFeed } from './public-feed.js'

interface TrackedTrendHandlerOptions {
  credentials?: () => { clientId: string; clientSecret: string }
  fetchDomestic?: typeof fetchNaverSearchTrends
  now?: () => number
  sharedCache?: boolean
}

function readCredentials() {
  return { clientId: env.NAVER_CLIENT_ID ?? '', clientSecret: env.NAVER_CLIENT_SECRET ?? '' }
}

function findRequestedTrend(url: URL) {
  const route = url.pathname.match(/^\/api\/tracked-trends\/([a-z0-9-]+)\/?$/)
  return route ? findTrackedTrend(route[1]) : undefined
}

function removeRuntimeRouteParams(request: Request, url: URL, id: string) {
  if (request.method !== 'GET' || !url.search) return request

  // Vercel can append its matched dynamic path argument to Request.url.
  // The allowlisted pathname stays authoritative, including for the cache key.
  const parameters = [...url.searchParams]
  if (!parameters.length || !parameters.every(([name, value]) => (
    (name === 'id' || name === 'nxtPid') && value === id
  ))) return request

  url.search = ''
  return new Request(url, { headers: request.headers, signal: request.signal })
}

export function createTrackedTrendHandler({
  credentials = readCredentials, fetchDomestic = fetchNaverSearchTrends, now = Date.now, sharedCache = false,
}: TrackedTrendHandlerOptions = {}) {
  function createCandidateFeed(trend: TrackedTrend) {
    const unavailable = (): TrackedTrendSnapshot => ({
      id: trend.id, generatedAt: new Date(now()).toISOString(), status: 'unavailable', domestic: null,
    })

    return createPublicFeed<TrackedTrendSnapshot>({
      sharedKey: sharedCache ? `naver-tracked-v1:${trend.id}` : undefined,
      async load() {
        const { clientId, clientSecret } = credentials()
        if (!clientId.trim() || !clientSecret.trim()) return unavailable()

        const fetchedAt = new Date(now())
        const { startDate, endDate, series } = await fetchDomestic({
          clientId, clientSecret, keywords: [trend.keywordKo], now: fetchedAt,
        })
        const match = series.find(({ keyword }) => keyword === trend.keywordKo)
        if (!match || match.status === 'unavailable') return unavailable()

        return {
          id: trend.id,
          generatedAt: fetchedAt.toISOString(),
          status: match.status,
          domestic: { startDate, endDate, points: match.points },
        }
      },
      unavailable,
      isUsable: ({ status }) => status !== 'unavailable',
      asStale: (snapshot) => ({ ...snapshot, stale: true }),
      now,
      refreshSeconds: 6 * 60 * 60,
      unavailableRefreshSeconds: 2 * 60,
      statusCode: ({ status }) => status === 'unavailable' ? 503 : 200,
    })
  }

  const feeds = new Map<string, ReturnType<typeof createCandidateFeed>>()

  function getCandidateFeed(trend: TrackedTrend) {
    let serve = feeds.get(trend.id)
    if (!serve) {
      serve = createCandidateFeed(trend)
      feeds.set(trend.id, serve)
    }
    return serve
  }

  async function handleTrackedTrendRequest(request: Request) {
    const url = new URL(request.url)
    const trend = findRequestedTrend(url)
    if (!trend) {
      return Response.json({ error: 'Tracked trend not found' }, {
        status: 404,
        headers: { 'Cache-Control': 'no-store' },
      })
    }
    return getCandidateFeed(trend)(removeRuntimeRouteParams(request, url, trend.id))
  }

  return Object.assign(handleTrackedTrendRequest, {
    getSnapshot: (trend: TrackedTrend) => getCandidateFeed(trend).getSnapshot(),
  })
}

export const handleTrackedTrendRequest = createTrackedTrendHandler({ sharedCache: true })
export const getTrackedTrendSnapshot = handleTrackedTrendRequest.getSnapshot
