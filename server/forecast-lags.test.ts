import { describe, expect, it } from 'vitest'
import { trackedTrends } from '../src/tracked-trend-catalog.js'
import { getForecastLagEvidence, type ForecastLagArchive } from './forecast-lags.js'
import { collectForecast } from './forecast.js'
import { unavailableGoogleFeed } from './google-feed.js'

const now = new Date('2026-11-30T15:30:00.000Z') // December 1 in Korea.
const candidateId = 'cur-test-linked-lag'
const link = {
  trend_id: candidateId,
  related_historical_id: 'pokemon-go',
  foreign_surge_date: '2026-08-25',
  foreign_surge_precision: 'DAY',
  source_url: 'https://reports.example/dated-surge-fixture',
  source_publication_date: '2026-09-01',
  signal_window: '2026-08-25/2026-09-01',
}
const past = {
  trend_id: 'pokemon-go', name_ko: '포켓몬 GO',
  foreign_surge_date: '2016-07', foreign_surge_precision: 'MONTH',
  korea_surge_date: '2017-01', korea_surge_precision: 'MONTH',
  lag_months: 6, lag_method: 'month_bucket_difference', evidence_tier: 'BOTH',
  source_ids: ['pokemon-go-s01'], observed_as_of: '2026-11-26',
}
const source = {
  source_id: 'pokemon-go-s01', trend_id: 'pokemon-go', evidence_role: 'MULTI_SCOPE',
  url: 'https://en.yna.co.kr/view/AEN20170125006800320', supported_fact: '글로벌 히트 6개월 후 한국 출시',
}

function table(row: Record<string, unknown>) {
  return { columns: Object.keys(row), rows: [Object.values(row)] }
}

const archive: ForecastLagArchive = { current: table(link), historical: table(past), sources: table(source) }

describe('보관된 실제 시차 근거', () => {
  it('연결된 사례의 월별 시차와 후보 급상승 이후 한국 달 경과를 계산해요', () => {
    expect(getForecastLagEvidence(now, archive)[candidateId]).toMatchObject({
      name: '포켓몬 GO',
      url: source.url,
      observedAt: '2026-11-26',
      overseasSurgeAt: '2016-07',
      koreaSurgeAt: '2017-01',
      candidateOverseasSurgeAt: '2026-08-25',
      lagMonths: 6,
      elapsedMonths: 4,
    })
  })

  it('첨부 후보의 빈 연결값이나 근거 없는 맵을 자동으로 채우지 않아요', () => {
    expect(getForecastLagEvidence(now)).toEqual({})
    expect(getForecastLagEvidence(now, { ...archive, current: table({ ...link, related_historical_id: null }) })).toEqual({})
    expect(getForecastLagEvidence(now, { ...archive, current: table({ ...link, related_historical_id: 'unknown' }) })).toEqual({})
    expect(getForecastLagEvidence(now, { ...archive, current: table({ ...link, foreign_surge_date: null }) })).toEqual({})
  })

  it('정밀도가 부족하거나 미래 날짜, 출처 누락, 시차 충돌이 있으면 거부해요', () => {
    const invalidArchives: ForecastLagArchive[] = [
      { ...archive, current: table({ ...link, foreign_surge_date: '2026-12-02' }) },
      { ...archive, current: table({ ...link, foreign_surge_date: '2026-02-30' }) },
      { ...archive, historical: table({ ...past, korea_surge_date: '2017', korea_surge_precision: 'YEAR' }) },
      { ...archive, historical: table({ ...past, evidence_tier: 'PARTIAL' }) },
      { ...archive, historical: table({ ...past, source_ids: ['wrong'] }) },
      { ...archive, sources: table({ ...source, url: '' }) },
      { ...archive, historical: table({ ...past, lag_months: 7 }) },
    ]
    for (const invalid of invalidArchives) expect(getForecastLagEvidence(now, invalid)).toEqual({})
  })

  it('예보 수집이 검증된 사례를 엔진에 전달하고 남은 기간을 표시해요', async () => {
    const snapshot = await collectForecast({
      tracked: [{ ...trackedTrends[0], id: candidateId }],
      now: () => now,
      lagArchive: archive,
      readDiscovery: async () => ({ status: 'unavailable', discoveryStatus: 'unavailable', generatedAt: now.toISOString() }),
      readGoogle: async () => unavailableGoogleFeed(now),
      readTrackedNaver: async () => ({ attemptedAt: now.toISOString(), records: [] }),
      readPreviousRanks: async () => undefined,
      recordForecast: async () => {},
    })
    expect(snapshot.trends[0]).toMatchObject({
      id: candidateId,
      history: { name: '포켓몬 GO', lagMonths: 6, elapsedMonths: 4 },
      remain: { from: 2, to: 3 },
    })
  })
})
