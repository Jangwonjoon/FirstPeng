import { describe, expect, it } from 'vitest'
import { calculateArrival, calculateEarly, filterTrends, getBestEntry, pollResults, rankTrends } from './landing'
import { predictionTrendId, sampleTrends } from './samples'

describe('상륙 예보 엔진', () => {
  const ranked = rankTrends()

  it('T1 · 트렌드 10개의 상륙 지수를 계산해요', () => {
    expect(ranked.map(({ landing }) => landing)).toEqual([94, 89, 86, 82, 78, 75, 73, 71, 69, 66])
  })

  it('T2 · 상륙 지수 순으로 순위 1~10을 매겨요', () => {
    expect(ranked.map(({ id, rank }) => [id, rank])).toEqual([
      ['home-cafe', 1],
      ['slow-spending', 2],
      ['ai-assistant', 3],
      ['mini-dessert', 4],
      ['analog-club', 5],
      ['voice-diary', 6],
      ['pistachio-drink', 7],
      ['running-goods', 8],
      ['family-photo', 9],
      ['popup-store', 10],
    ])
  })

  it('T3 · 미니어처 디저트에 뜬다 1표를 추가해도 비율은 64%, 지수는 82예요', () => {
    const mini = sampleTrends.find(({ id }) => id === predictionTrendId)
    expect(mini?.poll).toEqual({ up: 822, down: 462 })
    expect(pollResults(mini!.poll!, 'up')).toEqual({ up: 823, down: 462, total: 1285, upPercent: 64, downPercent: 36 })
    expect(rankTrends(sampleTrends, 'up').find(({ id }) => id === predictionTrendId)?.landing).toBe(82)
  })

  it('T4 · 참여 29명까지 초기 검색 신호만 반영해요', () => {
    expect(calculateEarly(76, { up: 28, down: 1 })).toBe(76)
    expect(calculateEarly(76, { up: 15, down: 15 })).toBe(63)
  })

  it('T5 · 어제 순위가 없으면 신규로 표시해요', () => {
    expect(ranked.find(({ id }) => id === 'voice-diary')?.delta).toBe('new')
  })

  it('T6 · 푸드만 골라도 전체 순위 4위와 7위를 유지해요', () => {
    expect(filterTrends(ranked, 'food').map(({ rank }) => rank)).toEqual([4, 7])
  })

  it('T10 · 해외 대비 국내 관심도에 따라 도착 단계를 계산해요', () => {
    expect([5, 20, 45, 70].map((domestic) => calculateArrival([100], [domestic]).stage)).toEqual([
      'before', 'soon', 'early', 'spread',
    ])
  })

  it('T11 · 국내 관심도가 3주 연속 하락하면 정점·하락을 우선해요', () => {
    expect(calculateArrival([100, 100, 100, 100], [80, 75, 70, 65])).toEqual({ stage: 'peak', ratio: 0.65 })
  })

  it('T13 · 지금 들어가기 좋은 1위는 미니어처 디저트예요', () => {
    expect(getBestEntry(ranked)?.id).toBe('mini-dessert')
  })
})
