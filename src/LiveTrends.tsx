import type { LiveTrend, LiveTrendSnapshot } from './live-trend-types'
import { useRefreshingSnapshot } from './useRefreshingSnapshot'
import './live-trends.css'

type DomesticInterest = NonNullable<LiveTrend['domestic']>

const collectionTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
})

const observationDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

const indexNumber = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })
const chartWidth = 220
const chartHeight = 54
const chartPadding = 4

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isTrend(value: unknown): value is LiveTrend {
  if (!isRecord(value)) return false
  if (typeof value.subject !== 'string' || typeof value.summary !== 'string' || typeof value.koreanKeyword !== 'string') return false
  if (!Array.isArray(value.sources) || !value.sources.length || !value.sources.every((source: unknown) => (
    isRecord(source) && typeof source.title === 'string' && typeof source.url === 'string' && /^https?:\/\//i.test(source.url)
  ))) return false

  const interest = value.domestic
  return interest === null || (
    isRecord(interest) && typeof interest.startDate === 'string' && typeof interest.endDate === 'string'
    && Array.isArray(interest.points) && interest.points.every((point: unknown) => (
      isRecord(point) && typeof point.week === 'string'
      && (point.index === null || (typeof point.index === 'number' && point.index >= 0 && point.index <= 100))
    ))
  )
}

function isSnapshot(value: unknown): value is LiveTrendSnapshot {
  if (!isRecord(value) || typeof value.generatedAt !== 'string' || !Number.isFinite(Date.parse(value.generatedAt))) return false
  if (value.status === 'unavailable' || value.status === 'empty') return true
  return value.status === 'ready' && Array.isArray(value.trends) && value.trends.every(isTrend)
}

function readSnapshot(value: unknown) {
  return isSnapshot(value) ? value : undefined
}

function reconcileSnapshot(previous: LiveTrendSnapshot | undefined, incoming: LiveTrendSnapshot): LiveTrendSnapshot {
  if (!previous || previous.status === 'unavailable') return incoming
  if (incoming.status === 'unavailable' || Date.parse(previous.generatedAt) > Date.parse(incoming.generatedAt)) {
    return { ...previous, stale: true }
  }
  if (previous.status !== 'ready' || incoming.status !== 'ready') return incoming
  if (previous.origin === 'web-search' && incoming.origin === 'attached-google-trends' && incoming.discoveryStatus === 'unavailable') {
    return { ...previous, stale: true }
  }

  const oldInterests = new Map(previous.trends.map(({ koreanKeyword, domestic }) => [koreanKeyword, domestic]))
  return {
    ...incoming,
    trends: incoming.trends.map((trend) => {
      const previousInterest = oldInterests.get(trend.koreanKeyword)
      return trend.domestic === null && previousInterest?.points.some(({ index }) => index !== null)
        ? { ...trend, domestic: previousInterest, domesticStale: true }
        : trend
    }),
  }
}

function timeLabel(timestamp: string, formatter: Intl.DateTimeFormat) {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime()) ? formatter.format(date) : undefined
}

function DateRange({ start, end }: { start: string; end: string }) {
  return (
    <p className="live-trend-meta">
      조회 기간 <time dateTime={start}>{timeLabel(start, observationDate) ?? start}</time>
      {' ~ '}
      <time dateTime={end}>{timeLabel(end, observationDate) ?? end}</time>
    </p>
  )
}

export function InterestChart({ interest }: { interest: DomesticInterest }) {
  const points = [...interest.points].sort((a, b) => a.week.localeCompare(b.week))
  const coordinates = points.map(({ week, index }, position) => ({
    week,
    index,
    x: points.length === 1
      ? chartWidth / 2
      : chartPadding + position * (chartWidth - chartPadding * 2) / (points.length - 1),
    y: index === null
      ? null
      : chartPadding + (100 - index) / 100 * (chartHeight - chartPadding * 2),
  }))
  const observations = coordinates.filter(({ index }) => index !== null)
  const latest = observations.at(-1)

  if (!latest || latest.index === null) {
    return (
      <>
        <DateRange start={interest.startDate} end={interest.endDate} />
        <p className="live-trend-meta">이 기간의 국내 검색 관심도 값이 없어요.</p>
      </>
    )
  }

  const line = coordinates.map(({ x, y }, position) => {
    if (y === null) return ''
    return `${position > 0 && coordinates[position - 1]?.y !== null ? 'L' : 'M'}${x},${y}`
  }).join(' ')

  const summary = points.map(({ week, index }) => (
    `${timeLabel(week, observationDate) ?? week} ${index === null ? '값 없음' : indexNumber.format(index)}`
  )).join(', ')

  return (
    <figure className="live-interest-chart">
      <div className="live-interest-plot">
        <div className="live-interest-scale" aria-hidden="true"><span>100</span><span>0</span></div>
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`네이버 주간 검색 관심도. ${summary}`}
        >
          <path
            className="live-interest-guides"
            d={`M0,${chartPadding} H${chartWidth} M0,${chartHeight - chartPadding} H${chartWidth}`}
            vectorEffect="non-scaling-stroke"
          />
          <path className="live-interest-line" d={line} vectorEffect="non-scaling-stroke" />
          {observations.map(({ x, y, week }) => (
            <circle key={week} cx={x} cy={y ?? undefined} r={1.75} />
          ))}
        </svg>
      </div>
      <figcaption>
        <DateRange start={interest.startDate} end={interest.endDate} />
        <p className="live-trend-meta">
          마지막 관측 주 <time dateTime={latest.week}>{timeLabel(latest.week, observationDate) ?? latest.week}</time>
          {' · '}<strong>관심도 {indexNumber.format(latest.index)}</strong>
        </p>
      </figcaption>
    </figure>
  )
}

function TrendCard({ trend }: { trend: LiveTrend }) {
  return (
    <li>
      <article className="live-trend-card">
        <div className="live-trend-story">
          <h3>{trend.subject}</h3>
          <p>{trend.summary}</p>
          <div className="live-trend-sources">
            <p className="live-trend-meta">해외 출처</p>
            <ul>
              {trend.sources.map(({ title, url }) => (
                <li key={url}><a href={url}>{title}</a></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="live-trend-interest">
          <h4>네이버 주간 검색 관심도</h4>
          <p className="live-trend-meta">검색어 <strong>{trend.koreanKeyword}</strong></p>
          {trend.domesticStale && <p className="live-trend-meta">이전 조회에서 확인한 관심도예요.</p>}
          {trend.domestic ? <InterestChart interest={trend.domestic} /> : (
            <p className="live-trend-meta">이 검색어의 네이버 관심도를 지금 확인할 수 없어요.</p>
          )}
        </div>
      </article>
    </li>
  )
}

export default function LiveTrends() {
  const { snapshot, refreshing, failed, refresh } = useRefreshingSnapshot('/api/live-trends', readSnapshot, reconcileSnapshot)
  const loading = refreshing && !snapshot
  const unavailable = !snapshot || snapshot.status === 'unavailable'
  const stale = !unavailable && (failed || snapshot.stale === true)
  const readySnapshot = snapshot?.status === 'ready' ? snapshot : undefined
  const trends = readySnapshot?.trends ?? []
  const hasDomesticObservations = trends.some(({ domestic }) => domestic?.points.some(({ index }) => index !== null))
  const fromAttachment = readySnapshot?.origin === 'attached-google-trends'
  const fetchedAt = snapshot ? timeLabel(snapshot.generatedAt, collectionTime) : undefined
  const timestampLabel = stale ? '마지막 확인' : fromAttachment ? '갱신 시각' : trends.length > 0 ? '수집 시각' : '조회 시각'
  const status = loading
    ? '실제 검색 동향을 불러오고 있어요.'
    : unavailable
      ? '지금 조회 결과를 불러오지 못했어요. 아래에서 첨부된 Google Trends 관측을 볼 수 있어요.'
      : stale
        ? '최신 자료를 확인하지 못해 이전 조회 결과를 보여드려요.'
        : trends.length === 0
          ? '이번 조회에서 표시할 해외 트렌드를 찾지 못했어요.'
          : ''

  return (
    <section className="live-trends" aria-labelledby="live-trends-title">
      <header className="live-trends-heading">
        <div>
          <h2 id="live-trends-title">실제 검색 동향</h2>
          <p className="live-trend-meta">해외 출처와 네이버 데이터랩</p>
        </div>
        <button type="button" className="live-refresh-button" aria-label="실제 검색 동향 새로고침" aria-disabled={refreshing} onClick={refresh}>
          {refreshing ? '조회 중' : '새로고침'}
        </button>
      </header>
      {fetchedAt && snapshot && (
        <p className="live-trend-meta">
          {timestampLabel} <time dateTime={snapshot.generatedAt}>{fetchedAt}</time> (한국 시간)
        </p>
      )}
      <p className={status ? 'live-trends-status' : 'sr-only'} role="status">
        {status || `해외 트렌드 ${trends.length}개를 불러왔어요.`}
      </p>
      {trends.length > 0 && (
        <>
          {fromAttachment && <p className="live-trends-status">첨부된 Google Trends의 관측 자료를 바탕으로 소개해요.</p>}
          <ul className="live-trend-list" role="list">
            {trends.map((trend) => (
              <TrendCard key={`${trend.subject}-${trend.koreanKeyword}`} trend={trend} />
            ))}
          </ul>
          {hasDomesticObservations && (
            <p className="live-trends-source live-trend-meta">
              국내 값은 조회 기간의 상대적인 검색 관심도예요.
              {' '}<a href="https://datalab.naver.com/keyword/trendSearch.naver">네이버 데이터랩</a>
            </p>
          )}
        </>
      )}
    </section>
  )
}
