import { describe, expect, it, vi } from 'vitest'
import { googleMarkets } from '../src/google-feed-types.js'
import { collectGoogleTrends, parseGoogleTrendingRss, unavailableGoogleFeed } from './google-feed.js'

function rss(items = '') {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0">
  <channel><title>Daily Search Trends</title>${items}</channel>
</rss>`
}

const collectionDate = new Date('2026-11-27T08:00:00Z')

describe('Google Trends RSS', () => {
  it('reads the provider namespace, traffic bucket, dates, and all items in feed order', () => {
    const titles = Array.from({ length: 17 }, (_, index) => `검색어 ${index}`)
    const xml = rss(`
      <item>
        <title>K-pop &amp; &#x1F680;</title>
        <ht:approx_traffic>5,000+</ht:approx_traffic>
        <link>https://trends.google.com/trending/rss?geo=KR</link>
        <pubDate>Fri, 27 Nov 2026 12:45:00 +0900</pubDate>
        <ht:news_item><title>관련 기사 제목</title></ht:news_item>
      </item>
      <item><title><![CDATA[휴일&일정]]></title><pubDate>unknown</pubDate></item>
      ${titles.map((title) => `<item><title>${title}</title></item>`).join('\n')}
    `)
    const items = parseGoogleTrendingRss(xml, 'KR')
    expect(items.map(({ title }) => title)).toEqual(['K-pop & 🚀', '휴일&일정', ...titles])
    expect(items[0]).toMatchObject({ searchVolume: '5,000+', publishedAt: '2026-11-27T03:45:00.000Z' })
    expect(items[1]).toMatchObject({ searchVolume: null, publishedAt: null })
    const source = new URL(items[0].sourceUrl)
    expect(source.origin + source.pathname).toBe('https://trends.google.com/trends/explore')
    expect(source.searchParams.get('geo')).toBe('KR')
    expect(source.searchParams.get('q')).toBe('K-pop & 🚀')
  })

  it.each([
    '<html><title>Temporarily unavailable</title></html>',
    '<rss><channel><item></channel></rss>',
    '<!DOCTYPE rss SYSTEM "https://example.com/untrusted.dtd"><rss><channel/></rss>',
    '<rss></rss>',
    rss('<item><pubDate>Fri, 27 Nov 2026 00:00:00 +0000</pubDate></item>'),
  ])('rejects a response that is not a usable RSS feed', (xml) => {
    expect(() => parseGoogleTrendingRss(xml, 'KR')).toThrow()
  })

  it('queries all ten allowlisted markets and preserves successful, empty, and failed statuses', async () => {
    const onMarketFailure = vi.fn()
    const fetcher = vi.fn<typeof fetch>(async (input, options) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe('https://trends.google.com/trending/rss')
      expect(options?.redirect).toBe('error')
      expect(options?.signal).toBeInstanceOf(AbortSignal)
      expect(options?.signal?.aborted).toBe(false)
      const region = url.searchParams.get('geo')
      if (region === 'TW') throw new Error('aborted')
      if (region === 'JP') return new Response('unavailable', { status: 503 })
      if (region === 'AU') return new Response(rss())
      return new Response(rss(`<item><title>검색어 ${region}</title></item>`))
    })

    const snapshot = await collectGoogleTrends({ fetcher, now: () => collectionDate, onMarketFailure })
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('geo'))).toEqual(
      googleMarkets.map(({ geo }) => geo),
    )
    expect(snapshot.fetchedAt).toBe(collectionDate.toISOString())
    expect(snapshot.markets.find(({ geo }) => geo === 'DE')).toMatchObject({
      sourceUrl: 'https://trends.google.com/trending?geo=DE',
      status: 'ready',
      items: [{ title: '검색어 DE', searchVolume: null, publishedAt: null }],
    })
    expect(snapshot.markets.find(({ geo }) => geo === 'AU')).toMatchObject({ status: 'empty', items: [] })
    expect(snapshot.markets.find(({ geo }) => geo === 'JP')).toMatchObject({ status: 'unavailable', items: [] })
    expect(snapshot.markets.find(({ geo }) => geo === 'TW')).toMatchObject({ status: 'unavailable', items: [] })
    expect(onMarketFailure.mock.calls.map(([geo]) => geo).sort()).toEqual(['JP', 'TW'])
  })

  it('bounds response bytes while reading and cancels the oversized stream', async () => {
    const cancel = vi.fn()
    const bytes = new Uint8Array(193 * 1024)
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(bytes) },
      cancel,
    })
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const region = new URL(String(input)).searchParams.get('geo')
      if (region === 'KR') return new Response(stream)
      if (region === 'US') return new Response(rss(), { headers: { 'content-length': String(bytes.length) } })
      return new Response(rss())
    })

    const snapshot = await collectGoogleTrends({ fetcher })
    expect(snapshot.markets.map(({ status }) => status)).toEqual(['unavailable', 'unavailable', ...Array(8).fill('empty')])
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('keeps the complete market selector in a fully unavailable snapshot', () => {
    const errorSnapshot = unavailableGoogleFeed(collectionDate)
    expect(errorSnapshot.fetchedAt).toBe('2026-11-27T08:00:00.000Z')
    expect(errorSnapshot.markets.map(({ geo }) => geo)).toEqual(googleMarkets.map(({ geo }) => geo))
    expect(errorSnapshot.markets.every(({ status, items }) => status === 'unavailable' && items.length === 0)).toBe(true)
  })
})
