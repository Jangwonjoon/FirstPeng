const endpoint = 'https://naverapihub.apigw.ntruss.com/search-trend/v1/search'
const hourMilliseconds = 60 * 60 * 1000
const dayMilliseconds = 24 * hourMilliseconds
const weekMilliseconds = 7 * dayMilliseconds
const weekCount = 12
const concurrentRequests = 3
const requestTimeoutMilliseconds = 8000
const providerErrorCodes = ['200', '300', '400', '401', '403', '429', '500'] as const

export interface NaverWeeklyPoint {
  week: string
  index: number | null
}

export interface NaverKeywordSeries {
  keyword: string
  status: 'available' | 'no-data' | 'unavailable'
  points: NaverWeeklyPoint[]
}

type NaverIssue = `HTTP ${number}` | `HTTP ${number}, code ${(typeof providerErrorCodes)[number]}`
  | 'invalid response' | 'connection failed'

interface NaverSearchTrendsOptions {
  clientId: string
  clientSecret: string
  keywords: readonly string[]
  now?: Date
  fetcher?: typeof fetch
  onFailure?: (issue: NaverIssue) => void
}

function isoDate(milliseconds: number) {
  return new Date(milliseconds).toISOString().slice(0, 10)
}

export function getNaverWeeklyRange(now: Date = new Date()) {
  // Shift the timestamp by UTC+9 so UTC calendar fields describe the date in Korea.
  const koreanDate = new Date(now.getTime() + 9 * hourMilliseconds)
  const daysSinceMonday = (koreanDate.getUTCDay() + 6) % 7
  const thisMonday = koreanDate.setUTCHours(0, 0, 0, 0) - daysSinceMonday * dayMilliseconds
  const firstMonday = thisMonday - weekCount * weekMilliseconds

  return {
    startDate: isoDate(firstMonday),
    endDate: isoDate(thisMonday - dayMilliseconds),
    weekStarts: Array.from({ length: weekCount }, (_, index) => isoDate(firstMonday + index * weekMilliseconds)),
  }
}

type WeeklyRange = ReturnType<typeof getNaverWeeklyRange>

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function parseIndexes(value: unknown, keyword: string, range: WeeklyRange) {
  const response = record(value)
  if (!response || response.startDate !== range.startDate || response.endDate !== range.endDate
    || response.timeUnit !== 'week' || !Array.isArray(response.results) || response.results.length > 1) return null

  const indexByWeek = new Map<string, number>()
  if (response.results.length === 0) return indexByWeek

  const group = record(response.results[0])
  if (group?.title !== keyword || !Array.isArray(group.keywords) || group.keywords.length !== 1
    || group.keywords[0] !== keyword || !Array.isArray(group.data)) return null

  for (const value of group.data) {
    const point = record(value)
    if (!point || typeof point.period !== 'string' || !range.weekStarts.includes(point.period)
      || typeof point.ratio !== 'number' || !Number.isFinite(point.ratio) || point.ratio < 0 || point.ratio > 100
      || indexByWeek.has(point.period)) return null
    indexByWeek.set(point.period, point.ratio)
  }

  return indexByWeek
}

export async function fetchNaverSearchTrends({
  clientId, clientSecret, keywords, now, fetcher = fetch, onFailure,
}: NaverSearchTrendsOptions) {
  const range = getNaverWeeklyRange(now)
  const uniqueKeywords = [...new Set(keywords.map((keyword) => keyword.trim()).filter(Boolean))]
  const series: NaverKeywordSeries[] = []

  const makeSeries = (keyword: string, indexByWeek: Map<string, number> | null): NaverKeywordSeries => ({
    keyword,
    status: indexByWeek === null ? 'unavailable' : indexByWeek.size > 0 ? 'available' : 'no-data',
    points: range.weekStarts.map((week) => ({ week, index: indexByWeek?.get(week) ?? null })),
  })

  const id = clientId.trim()
  const secret = clientSecret.trim()
  async function readKeyword(keyword: string) {
    if (!id || !secret) return makeSeries(keyword, null)

    try {
      // Keep the provider's normalization scoped to the search history of this keyword.
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-NCP-APIGW-API-KEY-ID': id,
          'X-NCP-APIGW-API-KEY': secret,
        },
        body: JSON.stringify({
          startDate: range.startDate,
          endDate: range.endDate,
          timeUnit: 'week',
          keywordGroups: [{ groupName: keyword, keywords: [keyword] }],
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(requestTimeoutMilliseconds),
      })

      if (!response.ok) {
        const details: unknown = await response.json().catch(() => undefined)
        const code = record(record(details)?.error)?.errorCode
        const knownCode = providerErrorCodes.find((value) => value === code)
        onFailure?.(knownCode ? `HTTP ${response.status}, code ${knownCode}` : `HTTP ${response.status}`)
        return makeSeries(keyword, null)
      }

      const indexes = parseIndexes(await response.json().catch(() => null), keyword, range)
      if (!indexes) onFailure?.('invalid response')
      return makeSeries(keyword, indexes)
    } catch {
      onFailure?.('connection failed')
      return makeSeries(keyword, null)
    }
  }

  for (let offset = 0; offset < uniqueKeywords.length; offset += concurrentRequests) {
    series.push(...await Promise.all(uniqueKeywords.slice(offset, offset + concurrentRequests).map(readKeyword)))
  }

  return { startDate: range.startDate, endDate: range.endDate, series }
}
