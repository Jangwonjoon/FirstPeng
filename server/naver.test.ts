import { describe, expect, it, vi } from 'vitest'
import { fetchNaverSearchTrends, getNaverWeeklyRange } from './naver'

const now = new Date('2026-11-27T07:00:00Z')
const range = getNaverWeeklyRange(now)
const credentials = { clientId: 'test-client', clientSecret: 'test-secret' }

function responseFor(keyword: string, data: unknown[]) {
  return Response.json({
    startDate: range.startDate,
    endDate: range.endDate,
    timeUnit: 'week',
    results: [{ title: keyword, keywords: [keyword], data }],
  })
}

describe('Naver DataLab weekly search trends', () => {
  it('uses the last twelve complete weeks across a midnight KST boundary', () => {
    const sunday = getNaverWeeklyRange(new Date('2026-11-29T14:59:59.999Z'))
    expect(sunday.startDate).toBe('2026-08-31')
    expect(sunday.endDate).toBe('2026-11-22')
    expect(sunday.weekStarts).toHaveLength(12)
    expect(sunday.weekStarts.at(-1)).toBe('2026-11-16')

    const monday = getNaverWeeklyRange(new Date('2026-11-29T15:00:00Z'))
    expect(monday).toEqual({
      startDate: '2026-09-07',
      endDate: '2026-11-29',
      weekStarts: [...sunday.weekStarts.slice(1), '2026-11-23'],
    })
  })

  it('requests an independent weekly index and preserves sparse periods and explicit zero', async () => {
    const keyword = '미니어처 디저트'
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe('https://naverapihub.apigw.ntruss.com/search-trend/v1/search')
      expect(init?.method).toBe('POST')
      expect(init?.redirect).toBe('error')
      const headers = new Headers(init?.headers)
      expect(headers.get('X-NCP-APIGW-API-KEY-ID')).toBe(credentials.clientId)
      expect(headers.get('X-NCP-APIGW-API-KEY')).toBe(credentials.clientSecret)
      expect(JSON.parse(String(init?.body))).toEqual({
        startDate: range.startDate,
        endDate: range.endDate,
        timeUnit: 'week',
        keywordGroups: [{ groupName: keyword, keywords: [keyword] }],
      })
      return responseFor(keyword, [
        { period: range.weekStarts[2], ratio: 100 },
        { period: range.weekStarts[0], ratio: 0 },
      ])
    })

    const result = await fetchNaverSearchTrends({ ...credentials, keywords: [keyword, ` ${keyword} `], now, fetcher })
    expect(fetcher).toHaveBeenCalledOnce()
    expect(result.series).toEqual([{
      keyword,
      status: 'available',
      points: range.weekStarts.map((week, index) => ({ week, index: index === 0 ? 0 : index === 2 ? 100 : null })),
    }])
  })

  it('keeps good series when another request fails and marks an empty group separately', async () => {
    const keywords = ['미니어처 디저트', '오류', '자료 부족']
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      const keyword = JSON.parse(String(init?.body)).keywordGroups[0].groupName
      if (keyword === '오류') return new Response(null, { status: 503 })
      return responseFor(keyword, keyword === '자료 부족' ? [] : [{ period: range.startDate, ratio: 12.34 }])
    })

    const result = await fetchNaverSearchTrends({ ...credentials, keywords, now, fetcher })
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(result.series.map(({ keyword, status }) => [keyword, status])).toEqual([
      ['미니어처 디저트', 'available'],
      ['오류', 'unavailable'],
      ['자료 부족', 'no-data'],
    ])
    expect(result.series[0].points[0].index).toBe(12.34)
    expect(result.series.slice(1).every(({ points }) => points.every(({ index }) => index === null))).toBe(true)
  })

  it.each([
    [{ period: '2026-11-23', ratio: 42 }],
    [{ period: range.startDate, ratio: '50' }],
    [{ period: range.startDate, ratio: 101 }],
    [{ period: range.startDate, ratio: 0 }, { period: range.startDate, ratio: 1 }],
  ])('rejects invalid or duplicate weekly observations (%j)', async (...points) => {
    const keyword = '미니어처 디저트'
    const fetcher = vi.fn<typeof fetch>(async () => responseFor(keyword, points))
    const result = await fetchNaverSearchTrends({ ...credentials, keywords: [keyword], now, fetcher })
    expect(result.series[0].status).toBe('unavailable')
    expect(result.series[0].points.every(({ index }) => index === null)).toBe(true)
  })

  it('makes no request without both credentials', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const result = await fetchNaverSearchTrends({ ...credentials, clientSecret: '', keywords: ['미니어처 디저트'], now, fetcher })
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.series[0].status).toBe('unavailable')
  })

  it.each([['200', 'HTTP 401, code 200'], ['unexpected provider value', 'HTTP 401']])(
    'reports only known error codes from API HUB gateway failures (%s)',
    async (errorCode, issue) => {
      const onFailure = vi.fn()
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
        error: { errorCode, message: 'Authentication Failed', details: 'Sensitive provider error details' },
      }, { status: 401 }))

      const result = await fetchNaverSearchTrends({ ...credentials, keywords: ['테스트'], now, fetcher, onFailure })
      expect(result.series[0].status).toBe('unavailable')
      expect(onFailure).toHaveBeenCalledExactlyOnceWith(issue)
    },
  )

  it('leaves API HUB request validation bodies out of diagnostics', async () => {
    const onFailure = vi.fn()
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      errMsg: 'Sensitive provider error details', errId: 'request identifier', body: 'request body',
    }, { status: 400 }))

    const result = await fetchNaverSearchTrends({ ...credentials, keywords: ['테스트'], now, fetcher, onFailure })
    expect(result.series[0].status).toBe('unavailable')
    expect(onFailure).toHaveBeenCalledExactlyOnceWith('HTTP 400')
  })
})
