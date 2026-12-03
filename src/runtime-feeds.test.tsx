// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GoogleTrendingNow from './GoogleTrendingNow'
import LiveTrends from './LiveTrends'
import type { GoogleTrendsFeed } from './google-feed-types'

const originalTime = '2026-11-27T08:00:00.000Z'
const laterTime = '2026-11-27T08:15:00.000Z'
const originalFeed = {
  fetchedAt: originalTime,
  markets: [
    {
      geo: 'KR',
      sourceUrl: 'https://trends.google.com/trending?geo=KR',
      status: 'ready',
      items: [{
        title: '한국 검색어',
        searchVolume: '20K+',
        publishedAt: null,
        sourceUrl: 'https://trends.google.com/trends/explore?geo=KR&q=korean',
      }],
    },
    {
      geo: 'JP',
      sourceUrl: 'https://trends.google.com/trending?geo=JP',
      status: 'empty',
      items: [],
    },
  ],
} satisfies GoogleTrendsFeed

let container: HTMLElement
let root: Root
let fetcher: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>

function json(payload: unknown) {
  return Promise.resolve(new Response(JSON.stringify(payload)))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  fetcher = vi.fn(() => json(originalFeed))
  vi.stubGlobal('fetch', fetcher)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('실제 검색 피드', () => {
  it('국가를 빨리 바꿔 보고, 특정 국가 조회 실패 시 마지막 확인 데이터와 시각을 유지해요', async () => {
    await act(async () => root.render(<GoogleTrendingNow />))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/google-trends')
    expect(container.querySelectorAll('select option')).toHaveLength(10)
    expect(container.textContent).toContain('20K+')

    const selector = container.querySelector('select')!
    act(() => {
      selector.value = 'JP'
      selector.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.textContent).toContain('일본에서 표시할 급상승 검색어가 없어요.')
    expect(fetcher).toHaveBeenCalledTimes(1)

    act(() => {
      selector.value = 'KR'
      selector.dispatchEvent(new Event('change', { bubbles: true }))
    })
    fetcher.mockImplementationOnce(() => json({
      fetchedAt: laterTime,
      markets: [{ ...originalFeed.markets[0], status: 'unavailable', items: [] }],
    }))
    await act(async () => container.querySelector('button')?.click())
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/google-trends')
    expect(container.textContent).toContain('한국 검색어')
    expect(container.textContent).toContain('최신 자료를 확인하지 못해 이전 조회 결과를 보여드려요.')
    expect(container.querySelector('time')?.dateTime).toBe(originalTime)
  })

  it('숨겨진 탭에서는 주기 조회를 건너뛰고, 돌아오면 즉시 조회해요', async () => {
    vi.useFakeTimers()
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)

    await act(async () => root.render(<GoogleTrendingNow />))
    expect(fetcher).toHaveBeenCalledTimes(1)
    visibility = 'hidden'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000)
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(fetcher).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTimeAsync(15 * 60 * 1000))
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('네이버 조회와 자료 없음 상태를 구분하고 미완료 요청을 취소해요', async () => {
    fetcher.mockImplementationOnce(() => json({
      status: 'ready',
      generatedAt: originalTime,
      origin: 'web-search',
      domesticStatus: 'no-data',
      trends: [{
        subject: '검색어',
        summary: '해외 출처 요약',
        koreanKeyword: '검색어',
        sources: [{ title: '출처', url: 'https://example.com/' }],
        domestic: { startDate: '2026-11-02', endDate: '2026-11-09', points: [{ week: '2026-11-02', index: null }] },
      }],
    }))
    await act(async () => root.render(<LiveTrends />))
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/live-trends')
    expect(container.textContent).toContain('이 기간의 국내 검색 관심도 값이 없어요.')

    fetcher.mockImplementationOnce(() => new Promise<Response>(() => {}))
    act(() => container.querySelector('button')?.click())
    const signal = fetcher.mock.calls[1]?.[1]?.signal
    expect(signal?.aborted).toBe(false)
    act(() => root.render(null))
    expect(signal?.aborted).toBe(true)
  })
})
