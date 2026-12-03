import { useState } from 'react'
import { googleMarkets, type GoogleFeedItem, type GoogleMarketCode, type GoogleMarketFeed } from './google-feed-types'
import { useRefreshingSnapshot } from './useRefreshingSnapshot'
import './live-trends.css'

interface MarketSnapshot extends GoogleMarketFeed {
  fetchedAt: string
  stale?: true
}

interface GoogleSnapshot {
  fetchedAt: string
  markets: MarketSnapshot[]
  stale?: true
}

const koreaTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isOfficialSource(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://trends.google.com/')
}

function isMarketCode(value: unknown): value is GoogleMarketCode {
  return googleMarkets.some(({ geo }) => geo === value)
}

function isItem(value: unknown): value is GoogleFeedItem {
  return isRecord(value) && typeof value.title === 'string' && isOfficialSource(value.sourceUrl)
    && (value.searchVolume === null || typeof value.searchVolume === 'string')
    && (value.publishedAt === null || typeof value.publishedAt === 'string')
}

function isMarket(value: unknown): value is GoogleMarketFeed {
  return isRecord(value) && isMarketCode(value.geo) && isOfficialSource(value.sourceUrl)
    && (value.status === 'ready' || value.status === 'empty' || value.status === 'unavailable')
    && Array.isArray(value.items) && value.items.every(isItem)
}

function readGoogleFeed(value: unknown): GoogleSnapshot | undefined {
  if (!isRecord(value) || typeof value.fetchedAt !== 'string' || !Number.isFinite(Date.parse(value.fetchedAt))
    || !Array.isArray(value.markets) || !value.markets.every(isMarket)) return undefined

  const { fetchedAt, stale } = value
  return {
    fetchedAt,
    stale: stale === true ? true : undefined,
    markets: value.markets.map((market) => ({ ...market, fetchedAt })),
  }
}

function reconcileGoogleFeed(previous: GoogleSnapshot | undefined, incoming: GoogleSnapshot): GoogleSnapshot {
  if (!previous) return incoming
  if (Date.parse(previous.fetchedAt) > Date.parse(incoming.fetchedAt)) return { ...previous, stale: true }

  return {
    ...incoming,
    markets: googleMarkets.flatMap(({ geo }) => {
      const next = incoming.markets.find((market) => market.geo === geo)
      const last = previous.markets.find((market) => market.geo === geo)
      if (next && next.status !== 'unavailable') return [next]
      if (last && last.status !== 'unavailable') return [{ ...last, stale: true }]
      return next ? [next] : []
    }),
  }
}

function displayTime(timestamp: string) {
  const value = Date.parse(timestamp)
  return Number.isFinite(value) ? koreaTime.format(value) : undefined
}

function FeedItem({ item }: { item: GoogleFeedItem }) {
  const publishedAt = item.publishedAt ? displayTime(item.publishedAt) : undefined
  return (
    <li className="google-feed-item">
      <a href={item.sourceUrl} aria-label={`${item.title} · Google Trends에서 검색어 보기`}>{item.title}</a>
      {(item.searchVolume || publishedAt) && (
        <div className="live-trend-meta google-feed-item-meta">
          {item.searchVolume && <span>검색량 {item.searchVolume}</span>}
          {publishedAt && item.publishedAt && <time dateTime={item.publishedAt}>{publishedAt}</time>}
        </div>
      )}
    </li>
  )
}

export default function GoogleTrendingNow() {
  const [selected, setSelected] = useState<GoogleMarketCode>('KR')
  const { snapshot, refreshing, failed, refresh } = useRefreshingSnapshot(
    '/api/google-trends',
    readGoogleFeed,
    reconcileGoogleFeed,
  )
  const market = snapshot?.markets.find(({ geo }) => geo === selected)
  const marketLabel = googleMarkets.find(({ geo }) => geo === selected)?.label
  const trackedMarkets = failed || snapshot?.stale ? undefined
    : snapshot?.markets.filter(({ status, stale: older }) => status !== 'unavailable' && !older).length
  const lastGood = market?.status === 'ready' || market?.status === 'empty'
  const stale = lastGood && (failed || market?.stale === true || snapshot?.stale === true)
  const source = market?.sourceUrl ?? `https://trends.google.com/trending?geo=${selected}`
  const status = refreshing && !market
    ? `${marketLabel} 급상승 검색어를 불러오고 있어요.`
    : stale
      ? '최신 자료를 확인하지 못해 이전 조회 결과를 보여드려요.'
      : !lastGood
        ? `${marketLabel} 급상승 검색어를 지금 확인할 수 없어요.`
        : market?.status === 'empty'
          ? `${marketLabel}에서 표시할 급상승 검색어가 없어요.`
          : ''

  return (
    <section className="live-trends google-now" aria-labelledby="google-now-title">
      <header className="live-trends-heading" data-tour="live-feed">
        <div>
          <h2 id="google-now-title">국가별 급상승 검색어</h2>
          <p className="live-trend-meta">
            Google Trending Now · 10개 지역
            {trackedMarkets !== undefined && trackedMarkets < 10 && ` 중 ${trackedMarkets}곳 조회 성공`}
          </p>
        </div>
      </header>
      <div className="live-feed-controls">
        <label className="google-market-picker">
          <span>지역</span>
          <select value={selected} onChange={(event) => {
            const geo = event.currentTarget.value
            if (isMarketCode(geo)) setSelected(geo)
          }}>
            {googleMarkets.map(({ geo, label }) => <option key={geo} value={geo}>{label}</option>)}
          </select>
        </label>
        <button type="button" className="live-refresh-button" aria-label="국가별 급상승 검색어 새로고침" aria-disabled={refreshing} onClick={refresh}>
          {refreshing ? '조회 중' : '새로고침'}
        </button>
      </div>
      {market?.fetchedAt && (
        <p className="live-trend-meta">
          {stale ? '마지막 확인' : lastGood ? '수집 시각' : '조회 시각'} <time dateTime={market.fetchedAt}>{displayTime(market.fetchedAt)}</time> (한국 시간)
        </p>
      )}
      <p className={status ? 'live-trends-status' : 'sr-only'} role="status">
        {status || `${marketLabel} 급상승 검색어 ${market?.items.length ?? 0}개를 불러왔어요.`}
      </p>
      {market?.status === 'ready' && (
        <>
          <p className="live-trend-meta">{marketLabel} 원본 피드 {market.items.length}개</p>
          <ul className="google-feed-list" role="list">
            {market.items.map((item) => <FeedItem key={`${item.title}-${item.publishedAt}`} item={item} />)}
          </ul>
        </>
      )}
      <p className="live-trend-meta"><a href={source}>Google Trending Now 출처</a></p>
    </section>
  )
}
