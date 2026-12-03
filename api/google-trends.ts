import { collectGoogleTrends, unavailableGoogleFeed } from '../server/google-feed.js'
import { createPublicFeed } from '../server/public-feed.js'

const serveGoogleTrends = createPublicFeed({
  sharedKey: 'google-trending-now-v1',
  load: () => collectGoogleTrends({
    onMarketFailure: (geo) => console.error(`Google Trends RSS unavailable for ${geo}`),
  }),
  unavailable: unavailableGoogleFeed,
  isUsable: ({ markets }) => markets.some(({ status }) => status !== 'unavailable'),
  asStale: (snapshot) => ({ ...snapshot, stale: true as const }),
})

export const getGoogleTrendsSnapshot = serveGoogleTrends.getSnapshot

export function GET(request: Request) {
  return serveGoogleTrends(request)
}
