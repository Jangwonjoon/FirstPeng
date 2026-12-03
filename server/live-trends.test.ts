import { describe, expect, it, vi } from 'vitest'
import { collectLiveTrends } from './live-trends'
import type { fetchNaverSearchTrends, NaverKeywordSeries } from './naver'
import { OpenAiRequestError, type LiveTrendCandidate } from './openai'

const now = new Date('2026-11-27T05:00:00Z')
const production = {
  VERCEL_ENV: 'production',
  OPENAI_API_KEY: 'openai-test-only',
  NAVER_CLIENT_ID: 'naver-id-test-only',
  NAVER_CLIENT_SECRET: 'naver-secret-test-only',
}

const candidates = [
  {
    subject: '테스트 해외 동향',
    summary: '연동 검증에 사용하는 모의 응답이에요.',
    koreanKeyword: '테스트 키워드',
    sources: [{ title: '테스트 출처', url: 'https://example.org/trend' }],
  },
  {
    subject: '다른 테스트 동향',
    summary: '국내 검색 결과가 없어요.',
    koreanKeyword: '다른 키워드',
    sources: [{ title: '다른 테스트 출처', url: 'https://example.org/other' }],
  },
] satisfies LiveTrendCandidate[]

function naverResult(series: NaverKeywordSeries[]) {
  return { startDate: '2026-08-31', endDate: '2026-11-22', series }
}

describe('공개 검색 동향 스냅샷', () => {
  it('키가 없으면 공급자를 호출하지 않고 첨부 자료를 보여줘요', async () => {
    const discover = vi.fn()
    const fetchDomestic = vi.fn()

    await expect(collectLiveTrends({}, { discover, fetchDomestic, now })).resolves.toMatchObject({
      status: 'ready', generatedAt: now.toISOString(), origin: 'attached-google-trends',
      discoveryStatus: 'unavailable', domesticStatus: 'unavailable',
    })
    expect(discover).not.toHaveBeenCalled()
    expect(fetchDomestic).not.toHaveBeenCalled()
  })

  it('네이버 키가 일부 없으면 검색으로 확인한 해외 출처를 보여줘요', async () => {
    const discover = vi.fn().mockResolvedValue(candidates)
    const fetchDomestic = vi.fn()
    const configuration = { ...production, NAVER_CLIENT_ID: '' }

    await expect(collectLiveTrends(configuration, { discover, fetchDomestic, now }))
      .resolves.toMatchObject({
        status: 'ready', origin: 'web-search', discoveryStatus: 'available', domesticStatus: 'unavailable',
        trends: candidates.map((candidate) => ({ ...candidate, domestic: null })),
      })
    expect(discover).toHaveBeenCalledOnce()
    expect(fetchDomestic).not.toHaveBeenCalled()
  })

  it('OpenAI 키가 없으면 첨부 자료의 검색어에 네이버 자료를 붙여요', async () => {
    const discover = vi.fn()
    const fetchDomestic = vi.fn().mockResolvedValue(naverResult([
      { keyword: '노오븐', status: 'available', points: [{ week: '2026-08-31', index: 70 }] },
    ]))

    await expect(collectLiveTrends({ ...production, OPENAI_API_KEY: '' }, { discover, fetchDomestic, now }))
      .resolves.toMatchObject({
        status: 'ready', origin: 'attached-google-trends', discoveryStatus: 'unavailable', domesticStatus: 'available',
        trends: [{ koreanKeyword: '노오븐', domestic: { points: [{ week: '2026-08-31', index: 70 }] } }, { domestic: null }],
      })
    expect(discover).not.toHaveBeenCalled()
    expect(fetchDomestic).toHaveBeenCalledOnce()
  })

  it('검색에 성공했지만 후보가 없으면 공급자 실패와 구별해요', async () => {
    const discover = vi.fn().mockResolvedValue([])
    const fetchDomestic = vi.fn().mockResolvedValue(naverResult([]))
    await expect(collectLiveTrends(production, { discover, fetchDomestic, now })).resolves.toMatchObject({
      status: 'ready', origin: 'attached-google-trends', discoveryStatus: 'no-data', domesticStatus: 'unavailable',
    })
  })

  it('출처와 국내 지수를 결합하고 값이 없는 검색에도 조회 기간을 유지해요', async () => {
    const points = [{ week: '2026-08-31', index: 40 }, { week: '2026-09-07', index: null }]
    const noDataPoints = [{ week: '2026-08-31', index: null }, { week: '2026-09-07', index: null }]
    const search = naverResult([
      { keyword: candidates[0].koreanKeyword, status: 'available', points },
      { keyword: candidates[1].koreanKeyword, status: 'no-data', points: noDataPoints },
    ])
    const discover = vi.fn().mockResolvedValue(candidates)
    const fetchDomestic = vi.fn().mockResolvedValue(search)

    const snapshot = await collectLiveTrends(production, { discover, fetchDomestic, now })
    expect(fetchDomestic).toHaveBeenCalledWith(expect.objectContaining({
      keywords: candidates.map(({ koreanKeyword }) => koreanKeyword),
    }))
    expect(snapshot).toEqual({
      status: 'ready',
      generatedAt: now.toISOString(),
      origin: 'web-search',
      discoveryStatus: 'available',
      domesticStatus: 'available',
      trends: [
        { ...candidates[0], domestic: { startDate: search.startDate, endDate: search.endDate, points } },
        { ...candidates[1], domestic: { startDate: search.startDate, endDate: search.endDate, points: noDataPoints } },
      ],
    })
    expect(JSON.stringify(snapshot)).not.toMatch(/test-only/)
  })

  it('OpenAI 인증에 실패하면 첨부 자료의 검색어로 네이버 데이터를 조회해요', async () => {
    const discover = vi.fn().mockRejectedValue(new OpenAiRequestError(401, 'invalid_api_key'))
    const fetchDomestic = vi.fn().mockResolvedValue(naverResult([
      { keyword: '노오븐', status: 'available', points: [{ week: '2026-08-31', index: 40 }] },
      { keyword: '별 모양 트러블 패치', status: 'no-data', points: [] },
    ]))
    const onProviderIssue = vi.fn()

    const snapshot = await collectLiveTrends(production, { discover, fetchDomestic, onProviderIssue, now })
    expect(onProviderIssue).toHaveBeenCalledWith(expect.stringContaining('HTTP 401, invalid_api_key'))
    expect(fetchDomestic).toHaveBeenCalledWith(expect.objectContaining({
      keywords: ['노오븐', '별 모양 트러블 패치'],
    }))
    expect(snapshot).toMatchObject({
      status: 'ready',
      origin: 'attached-google-trends',
      discoveryStatus: 'unavailable',
      domesticStatus: 'available',
      trends: [
        { koreanKeyword: '노오븐', sources: [{ title: 'Google Trends · 미국' }] },
        { koreanKeyword: '별 모양 트러블 패치', domestic: { startDate: '2026-08-31', endDate: '2026-11-22', points: [] } },
      ],
    })
  })

  it('모든 네이버 요청이 실패해도 해외 출처는 표시해요', async () => {
    const discover = vi.fn().mockResolvedValue(candidates)
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>()
    fetchDomestic.mockImplementation(async ({ onFailure }) => {
      onFailure?.('HTTP 401')
      return naverResult([
        { keyword: candidates[0].koreanKeyword, status: 'unavailable', points: [] },
        { keyword: candidates[1].koreanKeyword, status: 'unavailable', points: [] },
      ])
    })

    const onProviderIssue = vi.fn()
    await expect(collectLiveTrends(production, { discover, fetchDomestic, onProviderIssue, now }))
      .resolves.toMatchObject({ status: 'ready', origin: 'web-search', domesticStatus: 'unavailable' })
    expect(onProviderIssue).toHaveBeenCalledWith(expect.stringContaining('Naver DataLab collection failed (HTTP 401)'))
  })

  it('일부 네이버 조회가 실패하면 진단용 실패 건수를 남기고 값이 없는 정상 응답과 구별해요', async () => {
    const discover = vi.fn().mockResolvedValue(candidates)
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>(async ({ onFailure }) => {
      onFailure?.('HTTP 401, code 200')
      return naverResult([
        { keyword: candidates[0].koreanKeyword, status: 'no-data', points: [] },
        { keyword: candidates[1].koreanKeyword, status: 'unavailable', points: [] },
      ])
    })

    const onProviderIssue = vi.fn()
    await expect(collectLiveTrends(production, { discover, fetchDomestic, onProviderIssue, now }))
      .resolves.toMatchObject({
        status: 'ready',
        domesticStatus: 'no-data',
        trends: [
          { domestic: { startDate: '2026-08-31', endDate: '2026-11-22', points: [] } },
          { domestic: null },
        ],
      })
    expect(onProviderIssue).toHaveBeenCalledWith(expect.stringContaining('HTTP 401, code 200) for 1/2 queries'))
  })
})
