import { env } from 'node:process'
import { collectLiveTrends, type RuntimeLiveTrendSnapshot } from '../server/live-trends.js'
import { createPublicFeed } from '../server/public-feed.js'

const serveLiveTrends = createPublicFeed<RuntimeLiveTrendSnapshot>({
  sharedKey: 'live-discovery-v1',
  load: () => collectLiveTrends({
    OPENAI_API_KEY: env.OPENAI_API_KEY,
    NAVER_CLIENT_ID: env.NAVER_CLIENT_ID,
    NAVER_CLIENT_SECRET: env.NAVER_CLIENT_SECRET,
  }, { onProviderIssue: (message) => console.warn(message) }),
  unavailable: () => ({ status: 'unavailable', generatedAt: new Date().toISOString(), discoveryStatus: 'unavailable' }),
  isUsable: (snapshot) => snapshot.status === 'empty' || (snapshot.status === 'ready'
    && (snapshot.discoveryStatus === 'available' || snapshot.domesticStatus !== 'unavailable')),
  asStale: (snapshot) => ({ ...snapshot, stale: true }),
})

export const getLiveTrendsSnapshot = serveLiveTrends.getSnapshot

export function GET(request: Request) {
  return serveLiveTrends(request)
}
