import { describe, expect, it } from 'vitest'
import { rankTrends } from './landing'
import { matchRankedTrends } from './match'

const rankings = rankTrends()

describe('맞춤 탐색', () => {
  it('조건을 고르지 않으면 트렌드 10개를 상륙 지수 순으로 유지해요', () => {
    const { matches } = matchRankedTrends(rankings, {})
    expect(matches).toHaveLength(10)
    expect(matches).toEqual(rankings)
  })

  it('메뉴·디저트와 주말에 피스타치오 음료가 맞아요', () => {
    const { matches } = matchRankedTrends(rankings, { use: 'menu', time: 1 })
    expect(matches.map(({ id }) => id)).toEqual(['pistachio-drink'])
  })

  it('바이브코딩, 주말, 예산 0원에 음성 메모 일기 앱이 맞아요', () => {
    const { matches } = matchRankedTrends(rankings, { use: 'app', time: 1, budget: 0 })
    expect(matches.map(({ id }) => id)).toEqual(['voice-diary'])
  })

  it('순위를 산출한 예보만 사용하고, 선택하지 않은 정보의 기록 유무는 따지지 않아요', () => {
    const [first, second] = rankings
    const incomplete = { ...first, uses: null, time: null, cost: null }
    const unranked = { ...second, rank: null }

    expect(matchRankedTrends([incomplete, unranked], {})).toEqual({
      matches: [incomplete], rankedCount: 1, unverifiedCount: 0,
    })
  })

  it('기록된 활용 목적은 사용하고, 비용이나 시간이 필요한 경우에만 보류해요', () => {
    const known = rankings.find(({ id }) => id === 'pistachio-drink')!
    const incomplete = { ...known, time: null, cost: null }

    expect(matchRankedTrends([incomplete], { use: 'menu' }).matches).toEqual([incomplete])
    expect(matchRankedTrends([incomplete], { use: 'menu', budget: 1 })).toEqual({
      matches: [], rankedCount: 1, unverifiedCount: 1,
    })
    expect(matchRankedTrends([incomplete], { use: 'app', time: 1 }).unverifiedCount).toBe(0)
  })
})
