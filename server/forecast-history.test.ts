import { describe, expect, it } from 'vitest'
import { buildForecast, discoveredForecastId } from '../src/engine/forecast.js'
import { getPreviousForecastRanks, getStoredForecastRecord, rememberForecast } from './forecast-history.js'

describe('예보 이력', () => {
  it('한국 날짜가 바뀐 뒤 전날 점수로 배정된 순위만 비교하고 이전 웹 예보도 보존해요', async () => {
    const now = new Date('2031-01-03T14:59:00Z')
    const keyword = '이력 확인'
    const snapshot = buildForecast({
      now, tracked: [],
      discovery: {generatedAt: now.toISOString(), status:'ready', origin:'web-search', domesticStatus:'no-data', trends:[
        {subject:keyword, koreanKeyword:keyword, summary:keyword, sources:[{title:'확인 출처', url:'https://example.org/a'}], domestic:null},
      ]},
    })
    await rememberForecast(snapshot)
    const id = discoveredForecastId(keyword)
    expect(await getPreviousForecastRanks(now)).toBeUndefined()
    expect(await getPreviousForecastRanks(new Date('2031-01-03T15:01:00Z'))).toEqual({[id]:1})
    expect((await getStoredForecastRecord(id))?.trend.name).toBe(keyword)
  })
})
