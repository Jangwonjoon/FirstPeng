import { SaxesParser } from 'saxes'
import {
  googleMarkets,
  type GoogleFeedItem,
  type GoogleMarketCode,
  type GoogleMarketFeed,
  type GoogleTrendsFeed,
} from '../src/google-feed-types.js'

const googleOrigin = 'https://trends.google.com'
const trendsRssNamespace = `${googleOrigin}/trending/rss`
const maxRssBytes = 192 * 1024
const timeoutMs = 6500

type RssField = 'title' | 'searchVolume' | 'pubDate'

function trendsUrl(path: string, geo: GoogleMarketCode, keyword?: string) {
  const url = new URL(path, googleOrigin)
  url.searchParams.set('geo', geo)
  if (keyword) url.searchParams.set('q', keyword)
  return url.href
}

function rssField(local: string, uri: string): RssField | undefined {
  if (uri === trendsRssNamespace && local === 'approx_traffic') return 'searchVolume'
  if (uri === '' && (local === 'title' || local === 'pubDate')) return local
  return undefined
}

export function parseGoogleTrendingRss(xml: string, geo: GoogleMarketCode): GoogleFeedItem[] {
  const parser = new SaxesParser({ xmlns: true })
  const items: GoogleFeedItem[] = []
  let depth = 0
  let hasChannel = false
  let item: Partial<Record<RssField, string>> | undefined
  let field: RssField | undefined
  let fieldText = ''

  parser.on('doctype', () => { throw new Error('Unexpected RSS doctype') })

  parser.on('opentag', ({ local, uri }) => {
    depth += 1
    if (depth === 1 && (local !== 'rss' || uri !== '')) throw new Error('Expected an RSS feed')
    if (depth === 2) {
      if (local !== 'channel' || uri !== '' || hasChannel) throw new Error('Expected one RSS channel')
      hasChannel = true
    }
    if (depth === 3 && local === 'item' && uri === '') item = {}
    if (depth === 4 && item) {
      field = rssField(local, uri)
      fieldText = ''
    }
    if (depth > 4 && field) throw new Error('Unexpected RSS field markup')
  })

  function collectText(text: string) {
    if (field) fieldText += text
  }

  parser.on('text', collectText)
  parser.on('cdata', collectText)

  parser.on('closetag', () => {
    if (depth === 4 && item && field) {
      if (item[field] !== undefined) throw new Error('Unexpected duplicate RSS field')
      item[field] = fieldText.trim()
      field = undefined
    }
    if (depth === 3 && item) {
      if (!item.title) throw new Error('Missing RSS item title')
      const date = item.pubDate ? Date.parse(item.pubDate) : NaN
      items.push({
        title: item.title,
        searchVolume: item.searchVolume || null,
        publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
        sourceUrl: trendsUrl('/trends/explore', geo, item.title),
      })
      item = undefined
    }
    depth -= 1
  })

  parser.write(xml).close()
  if (!hasChannel) throw new Error('Missing RSS channel')
  return items
}

async function readRss(response: Response) {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error(`Google Trends returned HTTP ${response.status}`)
  }
  if (!response.body) throw new Error('Missing RSS body')
  if (Number(response.headers.get('content-length')) > maxRssBytes) {
    await response.body.cancel().catch(() => {})
    throw new Error('RSS body exceeds size limit')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let xml = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return xml + decoder.decode()
      size += value.byteLength
      if (size > maxRssBytes) throw new Error('RSS body exceeds size limit')
      xml += decoder.decode(value, { stream: true })
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

function marketBase(geo: GoogleMarketCode) {
  return { geo, sourceUrl: trendsUrl('/trending', geo) }
}

export function unavailableGoogleFeed(now = new Date()): GoogleTrendsFeed {
  return {
    fetchedAt: now.toISOString(),
    markets: googleMarkets.map(({ geo }) => ({ ...marketBase(geo), status: 'unavailable', items: [] })),
  }
}

export async function collectGoogleTrends({
  fetcher = fetch,
  now = () => new Date(),
  onMarketFailure = (_geo: GoogleMarketCode) => {},
} = {}): Promise<GoogleTrendsFeed> {
  const markets = await Promise.all(googleMarkets.map(async ({ geo }): Promise<GoogleMarketFeed> => {
    const market = marketBase(geo)
    try {
      const response = await fetcher(trendsUrl('/trending/rss', geo), {
        headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      })
      const items = parseGoogleTrendingRss(await readRss(response), geo)
      return { ...market, status: items.length ? 'ready' : 'empty', items }
    } catch {
      onMarketFailure(geo)
      return { ...market, status: 'unavailable', items: [] }
    }
  }))
  return { fetchedAt: now().toISOString(), markets }
}
