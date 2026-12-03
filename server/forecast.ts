import { getGoogleTrendsSnapshot } from '../api/google-trends.js'
import { getLiveTrendsSnapshot } from '../api/live-trends.js'
import { buildForecast } from '../src/engine/forecast.js'
import type { ForecastSnapshot } from '../src/forecast-types.js'
import { trackedTrends, type TrackedTrend } from '../src/tracked-trend-catalog.js'
import type { TrackedTrendSnapshot } from '../src/tracked-trend-types.js'
import type { DomesticSearchTrend } from '../src/live-trend-types.js'
import { getPreviousForecastRanks, rememberForecast } from './forecast-history.js'
import { getForecastLagEvidence, type ForecastLagArchive } from './forecast-lags.js'
import { createPublicFeed } from './public-feed.js'
import { getTrackedTrendSnapshot } from './tracked-trends.js'

const concurrentTrackedQueries = 8

interface TrackedNaverBatch {
  attemptedAt: string
  records: TrackedTrendSnapshot[]
  stale?: true
}

type ProviderStatus = 'available' | 'partial' | 'no-data' | 'unavailable'

interface ForecastProviderSummary {
  status: ProviderStatus
  queriedAt: string | null
  stale?: true
}

export type RuntimeForecastSnapshot = ForecastSnapshot & {
  providers: {
    discovery: ForecastProviderSummary
    google: ForecastProviderSummary
    naver: ForecastProviderSummary & { available: number; noData: number; unavailable: number }
  }
  stale?: true
}

function unavailableTrackedBatch(now = new Date()): TrackedNaverBatch {
  return { attemptedAt: now.toISOString(), records: [] }
}

export async function collectTrackedNaverBatch({
  tracked = trackedTrends,
  readTracked = getTrackedTrendSnapshot,
  now = () => new Date(),
}: {
  tracked?: readonly TrackedTrend[]
  readTracked?: typeof getTrackedTrendSnapshot
  now?: () => Date
} = {}): Promise<TrackedNaverBatch> {
  const attemptedAt = now().toISOString()
  const records: TrackedTrendSnapshot[] = []
  for (let offset = 0; offset < tracked.length; offset += concurrentTrackedQueries) {
    const batch = tracked.slice(offset, offset + concurrentTrackedQueries)
    records.push(...await Promise.all(batch.map(async (trend): Promise<TrackedTrendSnapshot> => {
      try {
        return await readTracked(trend)
      } catch {
        return { id: trend.id, generatedAt: attemptedAt, status: 'unavailable', domestic: null }
      }
    })))
  }
  return { attemptedAt, records }
}

const trackedNaverFeed = createPublicFeed<TrackedNaverBatch>({
  sharedKey: 'naver-tracked-batch-v1',
  load: collectTrackedNaverBatch,
  unavailable: unavailableTrackedBatch,
  isUsable: ({ records }) => records.some(({ status, stale }) => status !== 'unavailable' && !stale),
  asStale: (snapshot) => ({ ...snapshot, stale: true }),
  refreshSeconds: 6 * 60 * 60,
  unavailableRefreshSeconds: 60 * 60,
})

function basicProviderSummary(
  status: ProviderStatus,
  queriedAt: string | null,
  stale?: true,
): ForecastProviderSummary {
  return { status, queriedAt, ...(stale ? { stale } : {}) }
}

function summarizeTrackedNaver(batch: TrackedNaverBatch | null, tracked: readonly TrackedTrend[]) {
  const records = new Map(batch?.records.map((record) => [record.id, record]))
  const domesticById: Record<string, DomesticSearchTrend | null> = {}
  let available = 0
  let noData = 0
  let unavailable = 0
  let hasStale = false
  let hasFresh = false
  for (const trend of tracked) {
    const record = records.get(trend.id)
    if (!record || record.status === 'unavailable') {
      domesticById[trend.id] = null
      unavailable += 1
      continue
    }
    if (record.status === 'no-data') noData += 1
    else available += 1
    const stale = batch?.stale || record.stale
    hasStale ||= Boolean(stale)
    hasFresh ||= !stale
    domesticById[trend.id] = {
      ...record.domestic,
      fetchedAt: record.generatedAt,
      ...(stale ? { stale } : {}),
    }
  }
  const status = unavailable === tracked.length ? 'unavailable'
    : unavailable > 0 || (hasStale && hasFresh) ? 'partial'
      : available > 0 ? 'available' : 'no-data'
  return {
    domesticById,
    summary: {
      ...basicProviderSummary(status, batch?.attemptedAt ?? null, hasStale && !hasFresh ? true : undefined),
      available, noData, unavailable,
    },
  }
}

function summarizeGoogle(google: Awaited<ReturnType<typeof getGoogleTrendsSnapshot>> | null) {
  if (!google || google.markets.every(({ status }) => status === 'unavailable')) {
    return basicProviderSummary('unavailable', google?.fetchedAt ?? null)
  }
  const partial = google.markets.some(({ status }) => status === 'unavailable')
  const hasItems = google.markets.some(({ status }) => status === 'ready')
  return basicProviderSummary(partial ? 'partial' : hasItems ? 'available' : 'no-data', google.fetchedAt, google.stale)
}

export function isRuntimeForecastUsable(snapshot: RuntimeForecastSnapshot) {
  return Object.values(snapshot.providers).some(({ status, stale }) => status !== 'unavailable' && !stale)
}

export function unavailableForecast(now = new Date()): RuntimeForecastSnapshot {
  return {
    ...buildForecast({ now, tracked: trackedTrends, historyById: getForecastLagEvidence(now) }),
    providers: {
      discovery: basicProviderSummary('unavailable', null),
      google: basicProviderSummary('unavailable', null),
      naver: {
        ...basicProviderSummary('unavailable', null),
        available: 0, noData: 0, unavailable: trackedTrends.length,
      },
    },
  }
}

export async function collectForecast({
  tracked = trackedTrends,
  now = () => new Date(),
  readDiscovery = getLiveTrendsSnapshot,
  readGoogle = getGoogleTrendsSnapshot,
  readTrackedNaver = trackedNaverFeed.getSnapshot,
  readPreviousRanks = getPreviousForecastRanks,
  recordForecast = rememberForecast,
  lagArchive,
}: {
  tracked?: readonly TrackedTrend[]
  now?: () => Date
  readDiscovery?: typeof getLiveTrendsSnapshot
  readGoogle?: typeof getGoogleTrendsSnapshot
  readTrackedNaver?: () => Promise<TrackedNaverBatch>
  readPreviousRanks?: typeof getPreviousForecastRanks
  recordForecast?: typeof rememberForecast
  lagArchive?: ForecastLagArchive
} = {}): Promise<RuntimeForecastSnapshot> {
  const [discovery, google, trackedNaver] = await Promise.all([
    Promise.resolve().then(readDiscovery).catch(() => null),
    Promise.resolve().then(readGoogle).catch(() => null),
    Promise.resolve().then(readTrackedNaver).catch(() => null),
  ])
  const assembledAt = now()
  const previousRanks = await readPreviousRanks(assembledAt).catch(() => ({}))
  const { domesticById, summary: naver } = summarizeTrackedNaver(trackedNaver, tracked)
  // Keep source records intact. The engine matches full aliases after NFKC, whitespace, and case normalization.
  const historyById = getForecastLagEvidence(assembledAt, lagArchive)
  const forecast = buildForecast({ now: assembledAt, tracked, discovery, google, domesticById, previousRanks, historyById })
  const snapshot: RuntimeForecastSnapshot = {
    ...forecast,
    providers: {
      discovery: basicProviderSummary(discovery?.discoveryStatus ?? 'unavailable', discovery?.generatedAt ?? null, discovery?.stale),
      google: summarizeGoogle(google),
      naver,
    },
  }
  if (!isRuntimeForecastUsable(snapshot)) return { ...snapshot, stale: true }
  await recordForecast(snapshot).catch(() => {})
  return snapshot
}
