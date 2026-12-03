import { describe, expect, it } from 'vitest'
import type { ForecastLagEvidence } from '../forecast-types.js'
import type { GoogleMarketFeed, GoogleMarketCode, GoogleTrendsFeed } from '../google-feed-types.js'
import type { DomesticSearchTrend, LiveTrendMeasurement, LiveTrendSnapshot } from '../live-trend-types.js'
import { trackedTrends, type TrackedTrend } from '../tracked-trend-catalog.js'
import { buildForecast, discoveredForecastId } from './forecast.js'

const now = new Date('2026-11-27T08:00:00Z')
const observedAt = '2026-11-27T07:55:00.000Z'
const noBake = trackedTrends.find(({ id }) => id === 'cur-no-bake-dessert')!
const star = trackedTrends.find(({ id }) => id === 'cur-star-patch')!
const weeks = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']

function domestic(indexes: (number | null)[]): DomesticSearchTrend {
  return {
    startDate: '2026-08-31', endDate: '2026-11-22', fetchedAt: observedAt,
    points: weeks.map((week, offset) => ({ week, index: indexes[offset] })),
  }
}

function googleMarket(geo: GoogleMarketCode, ...terms: string[]): GoogleMarketFeed {
  const sourceUrl = `https://trends.google.com/trending?geo=${geo}`
  return {
    geo, sourceUrl, status: 'ready',
    items: terms.map((title) => ({
      title, searchVolume: '100+', publishedAt: '2026-11-27T06:00:00.000Z',
      sourceUrl: `https://trends.google.com/trends/explore?geo=${geo}&q=${encodeURIComponent(title)}`,
    })),
  }
}

function qualitative(id: string, name: string): TrackedTrend {
  return { ...noBake, id, nameKo: name, keywordKo: name, nameEnLocal: name, keywordForeign: name, metricName: 'qualitative_signal', metricValue: '', metricUnit: '' }
}

describe('관측 근거로 계산하는 상륙 예보', () => {
  it('실제 출처의 해당 지표만 반영하고, 미확인 요소와 확인된 0점을 구별해요', () => {
    const snapshot = buildForecast({ now, tracked: trackedTrends })
    expect(snapshot.trends).toHaveLength(32)
    expect(snapshot.trends.every(({ evidence }) => evidence.length > 0)).toBe(true)

    const scored = snapshot.trends.find(({ id }) => id === noBake.id)
    expect(scored).toMatchObject({ landing: 8, coverage: 25, stage: null, remain: null, history: null, delta: null })
    expect(scored?.factors.map(({ weight }) => weight)).toEqual([25, 20, 20, 15, 10, 10])
    expect(scored?.factors.find(({ key }) => key === 'momentum')).toMatchObject({
      score: 30, points: 7.5, proxy: true,
      evidence: [{ metricLabel: 'posts_growth_lower_bound', metricValue: '40', metricUnit: 'percent', observedAt: noBake.observedAsOf }],
    })
    expect(scored?.factors.find(({ key }) => key === 'fit')).toMatchObject({ score: null, points: null, proxy: false })
    expect(snapshot.trends.find(({ id }) => id === star.id)).toMatchObject({ landing: null, coverage: 0, rank: null, delta: null })
    expect(snapshot.recommendation?.kind).toBe('observation')

    const declining = buildForecast({ now, tracked: [star], domesticById: { [star.id]: domestic([50, 40, 30, 20]) } }).trends[0]
    expect(declining).toMatchObject({ landing: 0, coverage: 15, rank: 1, stage: 'peak' })
  })

  it('해외 급상승 목록의 정확한 검색어 일치만 여러 지역의 관측으로 세어요', () => {
    const google: GoogleTrendsFeed = {
      fetchedAt: observedAt,
      markets: [
        googleMarket('US', 'NO BAKE DESSERT', 'different no bake dessert'),
        googleMarket('JP', 'no bake dessert'),
        googleMarket('KR', '노베이크 디저트'),
        googleMarket('AU', 'easy no bake dessert'),
      ],
    }
    const [result] = buildForecast({ now, tracked: [noBake], google }).trends
    expect(result).toMatchObject({ landing: 13, coverage: 25, stage: null })
    expect(result.overseas.map(({ geo, title, searchVolume }) => [geo, title, searchVolume])).toEqual([
      ['US', 'NO BAKE DESSERT', '100+'], ['JP', 'no bake dessert', '100+'],
    ])
    expect(result.evidence.filter(({ kind }) => kind === 'google')).toHaveLength(3)
    expect(buildForecast({ now, tracked: [noBake], google: { ...google, stale: true } }).trends[0].landing).toBe(8)
  })

  it('같은 검색어의 주간 관측 변화가 순위와 추천을 바꿔요', () => {
    const first = qualitative('fixed-ga', '가 후보')
    const second = qualitative('fixed-na', '나 후보')
    const high = domestic([20, 25, 60, 75])
    const low = domestic([12, 13, 18, 20])
    const tracked = [first, second]
    const previous = buildForecast({ now, tracked, domesticById: { [first.id]: low, [second.id]: high } })
    expect(previous.recommendation).toEqual({ id: second.id, kind: 'entry' })
    expect(previous.trends[0]).toMatchObject({ landing: 14, coverage: 15, rank: 1, delta: null, stage: 'early', domestic: high })

    const updated = buildForecast({
      now, tracked, domesticById: { [first.id]: high, [second.id]: low },
      previousRanks: { [first.id]: 2, [second.id]: 1 },
    })
    expect(updated.recommendation).toEqual({ id: first.id, kind: 'entry' })
    expect(updated.trends.map(({ id, rank, delta }) => [id, rank, delta])).toEqual([[first.id, 1, 1], [second.id, 2, -1]])
  })

  it('최근 연속 관측값이 빠졌거나 지난 자료를 받으면 단계와 국내 반응 점수를 보류해요', () => {
    const noData = domestic([25, null, 90, 100])
    const stale = { ...domestic([25, 28, 90, 100]), stale: true as const }
    const lastWeekMissing = { ...domestic([25, 28, 90, 100]), endDate: '2026-11-15' }
    for (const data of [noData, stale, lastWeekMissing]) {
      const [result] = buildForecast({ now, tracked: [star], domesticById: { [star.id]: data } }).trends
      expect(result).toMatchObject({ domestic: data, landing: null, coverage: 0, rank: null, stage: null, remain: null })
      expect(result.evidence.find(({ kind }) => kind === 'naver')).toMatchObject({ observedAt })
    }
  })

  it('최근 검색에서 실제로 연결된 출처의 후보만 추가하고 동일 트렌드는 합쳐요', () => {
    const newName = '새로운 베이킹 트렌드'
    const known = { subject: noBake.nameKo, koreanKeyword: noBake.keywordKo, summary: '검색 결과의 설명이에요.', domestic: null }
    const sources = [{ title: '국외 보도', url: 'https://press.example/observed-story' }]
    const discovery: LiveTrendSnapshot = {
      status: 'ready', origin: 'web-search', generatedAt: observedAt, domesticStatus: 'unavailable',
      trends: [
        { ...known, sources, topic: 'fashion', observedMarket: 'JP' },
        { ...known, subject: 'Overseas coverage of a new baking trend', koreanKeyword: ` ${newName} `, topic: 'food', observedMarket: 'US-CA', sources: [...sources, { title: '같은 매체', url: 'https://www.press.example/second' }] },
        { ...known, subject: '근거 없음', koreanKeyword: '근거 없는 키워드', sources: [] },
      ],
    }
    const result = buildForecast({ now, tracked: [noBake], discovery })
    const id = discoveredForecastId(newName)
    expect(id).toMatch(/^web-[a-f0-9]{16}$/)
    expect(discoveredForecastId('  새로운  베이킹 트렌드 ')).toBe(id)
    expect(result.trends.map(({ id }) => id)).toEqual([noBake.id, id])
    expect(result.trends[0]).toMatchObject({ topic: 'food', observedMarket: 'US' })
    expect(result.trends[0].evidence.map(({ kind }) => kind)).toContain('openai')
    expect(result.trends[1]).toMatchObject({ name: newName, landing: 5, coverage: 25, topic: 'food', observedMarket: 'US-CA', stage: null })
    expect(buildForecast({ now, tracked: [noBake], discovery: { ...discovery, stale: true } }).trends[1].landing).toBeNull()
  })

  it('보도에서 자동 추출한 수치가 높은 새 후보가 관측 순위 1위가 될 수 있어요', () => {
    const keyword = '새로 뜬 두부 카페'
    const url = 'https://press.example/news/tofu-shop-search'
    const discovery = (value: number, changes: Partial<LiveTrendMeasurement> = {}): LiveTrendSnapshot => ({
      status: 'ready', generatedAt: observedAt, origin: 'web-search', domesticStatus: 'unavailable',
      trends: [{
        subject: keyword, koreanKeyword: keyword, summary: '일본 검색 증가를 다룬 최근 보도가 있어요.', domestic: null,
        topic: 'food', observedMarket: 'JP', sources: [{ title: '국외 보도', url }],
        metric: {
          kind: 'reported_yoy', value, unit: 'percent', sourceUrl: url,
          observedAt: '2026-11-24', publishedAt: '2026-11-25', timeframe: '지난 12개월 전년 비교',
          quote: `Searches increased by ${value}% year over year.`, ...changes,
        },
      }],
    })
    const earlier = buildForecast({ now, tracked: trackedTrends, discovery: discovery(100) })
    const id = discoveredForecastId(keyword)
    expect(earlier.trends[0].id).not.toBe(id)
    const latest = buildForecast({ now, tracked: trackedTrends, discovery: discovery(400) })
    expect(latest.trends[0]).toMatchObject({ id, landing: 16, coverage: 25, rank: 1, stage: null })
    expect(latest.recommendation).toEqual({ id, kind: 'observation' })
    expect(latest.trends[0].factors[0]).toMatchObject({
      key: 'momentum', score: 63, points: 15.75,
      evidence: [{
        title: '보도에서 자동 추출 · 국외 보도', url, observedAt: '2026-11-24', publishedAt: '2026-11-25', metricValue: '400',
        note: '지난 12개월 전년 비교 · “Searches increased by 400% year over year.”',
      }],
    })
    for (const invalid of [{ sourceUrl: 'https://not-cited.example/' }, { publishedAt: '2026-12-01' }, { unit: 'creators' as const }]) {
      const withUnsupportedMeasure = buildForecast({ now, tracked: [], discovery: discovery(400, invalid) }).trends[0]
      expect(withUnsupportedMeasure).toMatchObject({ landing: 5, coverage: 25 })
      expect(withUnsupportedMeasure.evidence.some(({ metricValue }) => metricValue === '400')).toBe(false)
    }

    const creatorActivity = buildForecast({ now, tracked: [], discovery: discovery(50, {
      kind: 'creators_this_week', unit: 'creators', timeframe: '2026-11-18 ~ 2026-11-24', quote: '50 distinct creators contributed during the week.',
    }) }).trends[0]
    expect(creatorActivity).toMatchObject({ landing: 6, coverage: 10 })
    expect(creatorActivity.factors.find(({ key }) => key === 'momentum')?.score).toBeNull()
  })

  it('랭킹 동점은 안정적이고 비교 기록이 있을 때만 변동과 신규를 표시해요', () => {
    const ga = qualitative('fixed-ga', '가 후보')
    const na = qualitative('fixed-na', '나 후보')
    const sameSignal = domestic([10, 15, 40, 45])
    const input = { now, tracked: [na, ga], domesticById: { [ga.id]: sameSignal, [na.id]: sameSignal } }
    expect(buildForecast({ ...input, previousRanks: {} }).trends.map(({ id, rank, delta }) => [id, rank, delta])).toEqual([
      [ga.id, 1, null], [na.id, 2, null],
    ])
    expect(buildForecast({ ...input, previousRanks: { [ga.id]: 1 } }).trends.map(({ delta }) => delta)).toEqual([0, 'new'])
  })

  it('출처가 연결된 실제 급상승 날짜와 맞는 시차만 남은 기회에 쓰고 기간이 지났으면 보류해요', () => {
    const history: ForecastLagEvidence = {
      name: '비교 관측 사례', url: 'https://example.com/source', observedAt: '2025-10-01',
      overseasSurgeAt: '2025-01', koreaSurgeAt: '2025-07', candidateOverseasSurgeAt: '2026-09',
      lagMonths: 6, elapsedMonths: 2, notes: '날짜가 연결된 사례예요.',
    }
    const input = { now, tracked: [noBake] }
    expect(buildForecast(input).trends[0].remain).toBeNull()
    expect(buildForecast({ ...input, historyById: { [noBake.id]: history } }).trends[0]).toMatchObject({ history, remain: { from: 4, to: 5 } })
    expect(buildForecast({ ...input, historyById: { [noBake.id]: { ...history, lagMonths: 8 } } }).trends[0]).toMatchObject({ history: null, remain: null })
    expect(buildForecast({ ...input, historyById: { [noBake.id]: { ...history, candidateOverseasSurgeAt: '2026-05', elapsedMonths: 6 } } }).trends[0].remain).toBeNull()
  })
})
