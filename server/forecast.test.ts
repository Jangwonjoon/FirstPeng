import { describe, expect, it, vi } from 'vitest'
import { discoveredForecastId } from '../src/engine/forecast.js'
import { trackedTrends } from '../src/tracked-trend-catalog.js'
import type { TrackedTrendSnapshot } from '../src/tracked-trend-types.js'
import { collectForecast, collectTrackedNaverBatch, isRuntimeForecastUsable } from './forecast.js'
import { unavailableGoogleFeed } from './google-feed.js'
import type { RuntimeLiveTrendSnapshot } from './live-trends.js'
import { getNaverWeeklyRange } from './naver.js'

const now = new Date('2026-11-27T09:00:00.000Z')
const olderObservation = '2026-11-26T07:25:00.000Z'
const range = getNaverWeeklyRange(now)

const observedCandidate: TrackedTrendSnapshot = {
  id: trackedTrends[0].id,
  generatedAt: olderObservation,
  status: 'available',
  domestic: {
    startDate: range.startDate,
    endDate: range.endDate,
    points: range.weekStarts.map((week, offset) => ({ week, index: offset * 6 })),
  },
}

describe('실제 예보 수집', () => {
  it('병렬로 공급자 데이터를 읽고 실제 시각과 부분 실패를 보존해요', async () => {
    let allowProviders: () => void = () => {}
    const providerGate = new Promise<void>((resolve) => { allowProviders = resolve })
    const readDiscovery = vi.fn(async () => {
      await providerGate
      return { status: 'unavailable', discoveryStatus: 'unavailable', generatedAt: olderObservation } as const
    })
    const readGoogle = vi.fn(async () => {
      await providerGate
      return unavailableGoogleFeed(new Date(olderObservation))
    })
    const readTrackedNaver = vi.fn(async () => {
      await providerGate
      return {
        attemptedAt: olderObservation,
        records: [observedCandidate, { ...observedCandidate, id: trackedTrends[1].id, stale: true as const }],
      }
    })
    const readPreviousRanks = vi.fn(async () => ({ [observedCandidate.id]: 3 }))
    const recordForecast = vi.fn(async () => {})

    const pending = collectForecast({
      now: () => now, readDiscovery, readGoogle, readTrackedNaver, readPreviousRanks, recordForecast,
    })
    await vi.waitFor(() => [readDiscovery, readGoogle, readTrackedNaver].forEach((reader) => expect(reader).toHaveBeenCalledOnce()))
    allowProviders()
    const snapshot = await pending

    expect(snapshot.generatedAt).toBe(now.toISOString())
    expect(snapshot.trends).toHaveLength(32)
    expect(snapshot.trends.find(({ id }) => id === observedCandidate.id)?.domestic?.fetchedAt).toBe(olderObservation)
    expect(snapshot.trends.find(({ id }) => id === trackedTrends[1].id)?.domestic?.stale).toBe(true)
    expect(snapshot.providers).toMatchObject({
      discovery: { status: 'unavailable', queriedAt: olderObservation },
      google: { status: 'unavailable', queriedAt: olderObservation },
      naver: { status: 'partial', queriedAt: olderObservation, available: 2, noData: 0, unavailable: 30 },
    })
    expect(snapshot.providers.naver.stale).toBeUndefined()
    expect(readPreviousRanks).toHaveBeenCalledWith(now)
    expect(recordForecast).toHaveBeenCalledWith(snapshot)
  })

  it('공급자가 모두 없을 때 원래 후보의 출처와 보류 상태를 유지해요', async () => {
    const unavailable = async () => { throw new Error('provider unavailable') }
    const recordForecast = vi.fn(async () => {})
    const snapshot = await collectForecast({
      now: () => now,
      readDiscovery: unavailable,
      readGoogle: unavailable,
      readTrackedNaver: unavailable,
      readPreviousRanks: unavailable,
      recordForecast,
    })

    expect(snapshot.trends).toHaveLength(32)
    expect(snapshot.trends.every(({ stage, remain, evidence }) => stage === null && remain === null && evidence.length > 0)).toBe(true)
    expect(Object.values(snapshot.providers).every(({ status }) => status === 'unavailable')).toBe(true)
    expect(isRuntimeForecastUsable(snapshot)).toBe(false)
    expect(recordForecast).not.toHaveBeenCalled()
  })

  it('정확히 일치하는 검색어만 연결하고 관측이 바뀌면 같은 후보의 점수를 다시 계산해요', async () => {
    const tracked = [trackedTrends[0]]
    const newKeyword = '재활용 소재 보냉 파우치'
    const readDiscovery = async (): Promise<RuntimeLiveTrendSnapshot> => ({
      status: 'ready', origin: 'web-search', domesticStatus: 'no-data', discoveryStatus: 'available', generatedAt: olderObservation,
      trends: [
        {
          subject: tracked[0].nameKo, koreanKeyword: '  노베이크   디저트 ', summary: '출처가 보도한 노베이크 디저트 흐름.',
          sources: [{ title: '해외 기사', url: 'https://press.example/bake' }], domestic: null,
        },
        {
          subject: '해외에서 보도한 보냉 파우치', koreanKeyword: newKeyword, summary: '유통 출처의 보냉 파우치 소개.',
          sources: [{ title: '유통 기사', url: 'https://press.example/pouch' }], domestic: null,
        },
      ],
    })
    const readGoogle = async () => ({
      fetchedAt: olderObservation,
      markets: unavailableGoogleFeed(now).markets.map((market) => market.geo === 'US' ? {
        ...market, status: 'ready' as const,
        items: ['NO BAKE DESSERT', 'no bake dessert plates'].map((title) => ({
          title, searchVolume: '5000+', publishedAt: olderObservation, sourceUrl: 'https://trends.google.com/trends/explore?geo=US',
        })),
      } : market),
    })
    const options = {
      tracked, now: () => now, readDiscovery, readGoogle,
      readPreviousRanks: async () => undefined, recordForecast: async () => {},
    }
    const run = (value: number) => collectForecast({
      ...options,
      readTrackedNaver: async () => ({
        attemptedAt: olderObservation,
        records: [{
          ...observedCandidate,
          domestic: {
            ...observedCandidate.domestic,
            points: range.weekStarts.map((week, index) => ({
              week, index: index === 10 ? value - 2 : index === 11 ? value : 15,
            })),
          },
        }],
      }),
    })

    const before = await run(15)
    const after = await run(75)
    expect(after.trends.map(({ id }) => id).sort()).toEqual([tracked[0].id, discoveredForecastId(newKeyword)].sort())
    const original = before.trends.find(({ id }) => id === tracked[0].id)
    const updated = after.trends.find(({ id }) => id === tracked[0].id)
    expect(updated?.overseas.map(({ title, fetchedAt }) => ({ title, fetchedAt }))).toEqual([
      { title: 'NO BAKE DESSERT', fetchedAt: olderObservation },
    ])
    expect(updated?.landing).not.toBe(original?.landing)
    expect(updated?.domestic?.fetchedAt).toBe(olderObservation)
  })

  it('Naver 후보 32개를 최대 8개씩 조회하고 개별 실패 이후에도 계속해요', async () => {
    let active = 0
    let peak = 0
    const readTracked = vi.fn(async ({ id }): Promise<TrackedTrendSnapshot> => {
      active += 1
      peak = Math.max(peak, active)
      await Promise.resolve()
      active -= 1
      if (id === trackedTrends[1].id) throw new Error('single candidate failed')
      return { ...observedCandidate, id }
    })

    const batch = await collectTrackedNaverBatch({ readTracked, now: () => now })
    expect(peak).toBe(8)
    expect(readTracked).toHaveBeenCalledTimes(32)
    expect(batch.attemptedAt).toBe(now.toISOString())
    expect(batch.records).toHaveLength(32)
    expect(batch.records[0].generatedAt).toBe(olderObservation)
    expect(batch.records[1].status).toBe('unavailable')
    expect(batch.records[31].status).toBe('available')
  })
})
