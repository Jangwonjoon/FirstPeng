import { describe, expect, it, vi } from 'vitest'
import { createPublicFeed } from './public-feed.js'

interface Snapshot {
  generatedAt: string
  usable: boolean
  stale?: true
}

const url = 'https://first-peng.example/api/live-trends'
const fresh = { generatedAt: '2026-11-27T05:00:00.000Z', usable: true }
const unavailable = { generatedAt: '2026-11-27T05:15:00.000Z', usable: false }
const minutes = 60_000

function fixture(load = vi.fn<() => Promise<Snapshot>>().mockResolvedValue(fresh)) {
  let time = 0
  const serve = createPublicFeed<Snapshot>({
    load,
    unavailable: () => unavailable,
    isUsable: (snapshot) => snapshot.usable,
    asStale: (snapshot) => ({ ...snapshot, stale: true }),
    now: () => time,
  })
  return { serve, load, advanceBy: (interval: number) => { time += interval } }
}

describe('공개 동향 피드 캐시', () => {
  it('정해진 GET 요청만 받으며 쿼리 문자열로 수집을 실행할 수 없어요', async () => {
    const { serve, load } = fixture()
    const post = await serve(new Request(url, { method: 'POST' }))
    expect(post.status).toBe(405)
    expect(post.headers.get('Allow')).toBe('GET')
    const query = await serve(new Request(`${url}?refresh=yes`))
    expect(query.status).toBe(400)
    expect(query.headers.get('Cache-Control')).toBe('no-store')
    expect((await serve(new Request(`${url}?`))).status).toBe(400)
    expect(load).not.toHaveBeenCalled()
  })

  it('동시 요청을 한 번으로 합치고 15분 이내에는 다시 수집하지 않아요', async () => {
    const { serve, load, advanceBy } = fixture()
    const [one, two] = await Promise.all([serve(new Request(url)), serve(new Request(url))])
    expect(load).toHaveBeenCalledOnce()
    expect(one.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=900')
    expect(await one.json()).toEqual(fresh)
    expect(await two.json()).toEqual(fresh)

    advanceBy(10 * minutes)
    const bypassAttempt = await serve(new Request(url, { headers: { 'Cache-Control': 'no-cache' } }))
    expect(bypassAttempt.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=300')
    expect(load).toHaveBeenCalledOnce()

    advanceBy(5 * minutes)
    await serve(new Request(url))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('공급자 장애에는 기존 수집 시각을 유지한 마지막 데이터를 최대 24시간 보여줘요', async () => {
    const { serve, load, advanceBy } = fixture()
    load.mockResolvedValueOnce(fresh).mockRejectedValue(new Error('transient provider failure'))
    await serve(new Request(url))

    advanceBy(15 * minutes)
    const stale = await serve(new Request(url))
    expect(await stale.json()).toEqual({ ...fresh, stale: true })
    expect(load).toHaveBeenCalledTimes(2)
    expect(await (await serve(new Request(url))).json()).toEqual({ ...fresh, stale: true })
    expect(load).toHaveBeenCalledTimes(2)

    advanceBy(23 * 60 * minutes + 45 * minutes)
    expect(await (await serve(new Request(url))).json()).toEqual(unavailable)
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('정상 자료가 없는 첫 장애에서도 후속 요청마다 공급자를 호출하지 않아요', async () => {
    const { serve, load } = fixture()
    load.mockResolvedValue(unavailable)

    const result = await serve(new Request(url))
    expect(await result.json()).toEqual(unavailable)
    expect(result.status).toBe(200)
    expect(result.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=900')
    expect(await (await serve(new Request(url))).json()).toEqual(unavailable)
    expect(load).toHaveBeenCalledOnce()
  })

  it('서로 다른 핸들러에서도 같은 공유 캐시를 읽고 원래 수집 시간을 유지해요', async () => {
    const load = vi.fn(async (): Promise<Snapshot> => fresh)
    const options = {
      load,
      unavailable: () => unavailable,
      isUsable: (snapshot: Snapshot) => snapshot.usable,
      asStale: (snapshot: Snapshot): Snapshot => ({ ...snapshot, stale: true }),
      sharedKey: 'public-feed-test-cross-handler-v1',
    }
    const first = createPublicFeed(options)
    const other = createPublicFeed(options)
    expect(await first.getSnapshot()).toEqual(fresh)
    expect(await (await other(new Request(url))).json()).toEqual(fresh)
    expect(load).toHaveBeenCalledOnce()
  })
})
