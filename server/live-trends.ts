import type { LiveTrendSnapshot } from '../src/live-trend-types.js'
import { googleTrendObservations } from '../src/google-trends-observations.js'
import { fetchNaverSearchTrends } from './naver.js'
import { discoverLiveTrends, OpenAiRequestError } from './openai.js'

type LiveEnvironment = Partial<Record<'OPENAI_API_KEY' | 'NAVER_CLIENT_ID' | 'NAVER_CLIENT_SECRET' | 'VERCEL_ENV', string>>

export type RuntimeLiveTrendSnapshot = LiveTrendSnapshot & {
  discoveryStatus: 'available' | 'no-data' | 'unavailable'
  stale?: true
}

const attachedCandidates = googleTrendObservations.flatMap(({ title, series }) => {
  const abroad = series.find(({ geo }) => geo !== 'KR')
  const korea = series.find(({ geo }) => geo === 'KR')
  if (!abroad || !korea) return []

  return [{
    subject: title,
    summary: `첨부된 Google Trends 자료에서 ${abroad.market}의 ‘${abroad.keyword}’ 검색 추이를 관측했어요.`,
    koreanKeyword: korea.keyword,
    sources: [{ title: `Google Trends · ${abroad.market}`, url: abroad.sourceUrl }],
  }]
})

export async function collectLiveTrends(
  environment: LiveEnvironment,
  {
    now = new Date(),
    discover = discoverLiveTrends,
    fetchDomestic = fetchNaverSearchTrends,
    onProviderIssue = (_message: string) => {},
  } = {},
): Promise<RuntimeLiveTrendSnapshot> {
  const generatedAt = now.toISOString()
  const apiKey = environment.OPENAI_API_KEY?.trim()
  const clientId = environment.NAVER_CLIENT_ID?.trim()
  const clientSecret = environment.NAVER_CLIENT_SECRET?.trim()
  const discovered = apiKey ? await discover({
    apiKey,
    now,
    signal: AbortSignal.timeout(45_000),
  }).catch((error: unknown) => {
    const reason = error instanceof OpenAiRequestError
      ? ` (HTTP ${error.status}${error.code ? `, ${error.code}` : ''})`
      : ''
    onProviderIssue(`OpenAI trend collection failed${reason}. Using attached Google Trends observations.`)
    return null
  }) : null

  const discoveryStatus = discovered === null ? 'unavailable' : discovered.length ? 'available' : 'no-data'
  const origin = discovered?.length ? 'web-search' : 'attached-google-trends'
  const candidates = discovered?.length ? discovered : attachedCandidates
  if (candidates.length === 0) {
    return { status: discoveryStatus === 'unavailable' ? 'unavailable' : 'empty', generatedAt, discoveryStatus }
  }

  const naverIssues = new Set<string>()
  const domestic = clientId && clientSecret ? await fetchDomestic({
    clientId,
    clientSecret,
    now,
    keywords: candidates.map(({ koreanKeyword }) => koreanKeyword),
    onFailure: (issue) => naverIssues.add(issue),
  }).catch(() => null) : null

  const domesticStatus = domestic?.series.some(({ status }) => status === 'available')
    ? 'available'
    : domestic?.series.some(({ status }) => status === 'no-data')
      ? 'no-data'
      : 'unavailable'

  const failedQueries = domestic?.series.filter(({ status }) => status === 'unavailable').length ?? candidates.length
  if (clientId && clientSecret && failedQueries > 0) {
    const reason = naverIssues.size ? ` (${[...naverIssues].sort().join(' / ')})` : ''
    onProviderIssue(`Naver DataLab collection failed${reason} for ${failedQueries}/${candidates.length} queries. Showing available source evidence.`)
  }

  return {
    status: 'ready',
    generatedAt,
    origin,
    discoveryStatus,
    domesticStatus,
    trends: candidates.map((candidate) => {
      const weekly = domestic?.series.find(({ keyword }) => keyword === candidate.koreanKeyword)
      return {
        ...candidate,
        domestic: domestic && weekly && weekly.status !== 'unavailable'
          ? { startDate: domestic.startDate, endDate: domestic.endDate, points: weekly.points }
          : null,
      }
    }),
  }
}
