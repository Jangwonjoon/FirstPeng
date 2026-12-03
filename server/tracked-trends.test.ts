import { describe, expect, it, vi } from 'vitest'
import { trackedTrends } from '../src/tracked-trend-catalog.js'
import { fetchNaverSearchTrends, getNaverWeeklyRange } from './naver.js'
import { createTrackedTrendHandler } from './tracked-trends.js'

const observed = trackedTrends[0]
const now = Date.parse('2026-11-27T07:00:00.000Z')
const credentials = () => ({ clientId: 'fixture-id', clientSecret: 'fixture-secret' })

function request(id = observed.id, suffix = '', method = 'GET') {
  return new Request(`https://first-peng.test/api/tracked-trends/${id}${suffix}`, { method })
}

function makeDomestic(status: 'available' | 'no-data' | 'unavailable', keyword = observed.keywordKo) {
  const range = getNaverWeeklyRange(new Date(now))
  return {
    startDate: range.startDate,
    endDate: range.endDate,
    series: [{
      keyword,
      status,
      points: range.weekStarts.map((week, index) => ({ week, index: status === 'available' && index === 3 ? 100 : null })),
    }],
  }
}

describe('고정 관측 후보 네이버 조회', () => {
  it('허용 목록의 32개 검색어를 사용하고 임의 경로와 쿼리를 거절해요', async () => {
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>(async ({ keywords }) => {
      expect(keywords).toHaveLength(1)
      return makeDomestic('no-data', keywords[0])
    })
    const serve = createTrackedTrendHandler({ credentials, fetchDomestic, now: () => now })

    expect((await serve(request('custom-keyword'))).status).toBe(404)
    expect((await serve(request(observed.id, '?keyword=custom-keyword'))).status).toBe(400)
    const unsupported = await serve(request(observed.id, '', 'POST'))
    expect(unsupported.status).toBe(405)
    expect(unsupported.headers.get('Allow')).toBe('GET')
    expect(fetchDomestic).not.toHaveBeenCalled()

    expect(trackedTrends).toHaveLength(32)
    for (const trend of trackedTrends) {
      const response = await serve(request(trend.id))
      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toMatchObject({ id: trend.id, status: 'no-data' })
    }
    expect(fetchDomestic.mock.calls.map(([options]) => options.keywords[0]))
      .toEqual(trackedTrends.map(({ keywordKo }) => keywordKo))
  })

  it('실제 어댑터에 고정 검색어만 보내고 빠진 주는 null로 표시해요', async () => {
    const range = getNaverWeeklyRange(new Date(now))
    const provider = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      startDate: range.startDate, endDate: range.endDate, timeUnit: 'week', results: [{
        title: observed.keywordKo, keywords: [observed.keywordKo],
        data: [{ period: range.weekStarts[0], ratio: 0 }, { period: range.weekStarts[2], ratio: 100 }],
      }],
    }))
    const serve = createTrackedTrendHandler({
      credentials, now: () => now,
      fetchDomestic: (options) => fetchNaverSearchTrends({ ...options, fetcher: provider }),
    })

    const response = await serve(request())
    const result = await response.json()
    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=21600')
    expect(result).toMatchObject({
      id: observed.id,
      generatedAt: new Date(now).toISOString(),
      status: 'available',
      domestic: { startDate: range.startDate, endDate: range.endDate },
    })
    expect(result.domestic.points).toHaveLength(12)
    expect(result.domestic.points.slice(0, 3).map(({ index }: { index: number | null }) => index)).toEqual([0, null, 100])
    const [, settings] = provider.mock.calls[0]
    expect(JSON.parse(String(settings?.body))).toMatchObject({
      timeUnit: 'week',
      keywordGroups: [{ groupName: observed.keywordKo, keywords: [observed.keywordKo] }],
    })
    expect(JSON.stringify(result)).not.toContain('fixture-secret')
  })

  it('런타임의 일치하는 동적 경로 인수만 허용하고 같은 캐시를 사용해요', async () => {
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>().mockResolvedValue(makeDomestic('available'))
    const serve = createTrackedTrendHandler({ credentials, fetchDomestic, now: () => now })
    const id = observed.id
    const otherId = trackedTrends[1].id

    for (const suffix of [`?id=${otherId}`, `?nxtPid=${otherId}`, `?id=${id}&keyword=other`, `?id=${id}&id=${otherId}`]) {
      expect((await serve(request(id, suffix))).status).toBe(400)
    }
    expect(fetchDomestic).not.toHaveBeenCalled()
    expect((await serve(request(id, `?id=${id}`))).status).toBe(200)
    expect((await serve(request(id, `?nxtP%69d=${id}&id=${id}`))).status).toBe(200)
    expect((await serve(request(id))).status).toBe(200)
    expect(fetchDomestic).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ keywords: [observed.keywordKo] }))
  })

  it('동시에 열린 같은 후보는 한 번만 조회하고 6시간 동안 공유해요', async () => {
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>().mockResolvedValue(makeDomestic('available'))
    let clock = now
    const serve = createTrackedTrendHandler({ credentials, fetchDomestic, now: () => clock })

    const responses = await Promise.all([serve(request()), serve(request()), serve(request())])
    expect(responses.every(({ status }) => status === 200)).toBe(true)
    expect(fetchDomestic).toHaveBeenCalledTimes(1)
    clock += 6 * 60 * 60 * 1000 - 1000
    await serve(request())
    expect(fetchDomestic).toHaveBeenCalledTimes(1)
    clock += 1000
    await serve(request())
    expect(fetchDomestic).toHaveBeenCalledTimes(2)
  })

  it('사용 가능한 직전 결과가 있으면 실패 뒤에도 이전 조회 시각과 함께 표시해요', async () => {
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>()
      .mockResolvedValueOnce(makeDomestic('available'))
      .mockResolvedValue(makeDomestic('unavailable'))
    let clock = now
    const serve = createTrackedTrendHandler({ credentials, fetchDomestic, now: () => clock })

    await serve(request())
    clock += 6 * 60 * 60 * 1000
    const response = await serve(request())
    expect(response.status).toBe(200)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=120')
    await expect(response.json()).resolves.toMatchObject({
      status: 'available', stale: true, generatedAt: new Date(now).toISOString(),
    })
    await serve(request())
    expect(fetchDomestic).toHaveBeenCalledTimes(2)
  })

  it('정상 무자료와 연결 실패를 구분하고 실패한 요청도 잠시 합쳐요', async () => {
    let clock = now
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>()
      .mockResolvedValueOnce(makeDomestic('unavailable'))
      .mockResolvedValueOnce(makeDomestic('no-data'))
    const serve = createTrackedTrendHandler({ credentials, fetchDomestic, now: () => clock })

    const unavailable = await serve(request())
    expect(unavailable.status).toBe(503)
    expect(unavailable.headers.get('Cache-Control')).toBe('no-store')
    await expect(unavailable.json()).resolves.toMatchObject({ id: observed.id, status: 'unavailable', domestic: null })
    await serve(request())
    expect(fetchDomestic).toHaveBeenCalledTimes(1)

    clock += 2 * 60 * 1000
    const noData = await serve(request())
    expect(noData.status).toBe(200)
    await expect(noData.json()).resolves.toMatchObject({
      status: 'no-data',
      domestic: { points: getNaverWeeklyRange(new Date(now)).weekStarts.map((week) => ({ week, index: null })) },
    })
  })

  it('서비스 설정이 없으면 제공자 요청 없이 503을 표시해요', async () => {
    const fetchDomestic = vi.fn<typeof fetchNaverSearchTrends>()
    const serve = createTrackedTrendHandler({
      credentials: () => ({ clientId: '', clientSecret: '' }), fetchDomestic, now: () => now,
    })
    expect((await serve(request())).status).toBe(503)
    expect(fetchDomestic).not.toHaveBeenCalled()
  })
})
