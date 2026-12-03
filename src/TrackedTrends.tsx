import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { topicLabels } from './engine'
import { InterestChart } from './LiveTrends'
import { findTrackedTrend, trackedTrends, type TrackedTrend } from './tracked-trend-catalog'
import type { TrackedTrendSnapshot } from './tracked-trend-types'
import { useRefreshingSnapshot } from './useRefreshingSnapshot'
import './tracked-trends.css'

const categories = ['food', 'fashion', 'life', 'it', 'meme', 'mkt'] as const
const groups = categories.map((category) => ({
  category,
  trends: trackedTrends.filter((trend) => trend.category === category),
}))

const marketLabels: Record<string, string> = {
  US: '미국',
  JP: '일본',
  GLOBAL_PLATFORM: '글로벌 플랫폼',
  UNSPECIFIED_FOREIGN: '해외 (지역 정보 없음)',
}

const metricLabels: Record<string, string> = {
  '30d_growth': '영상 30일 증가율',
  category_rank: '조사 부문 순위',
  creators_this_week: '주간 참여 크리에이터',
  median_views_multiple: '중앙값 조회수 비율',
  posts_growth_lower_bound: '해시태그 게시물 증가율',
  reported_sales_spike: '보도된 판매 증가율',
  reported_yoy: '출처 기준 전년 대비',
  top_video_views: '상위 영상 조회수',
  units_since_listing: '출시 후 판매량',
  upvotes_snapshot: '관측 시점 추천 수',
}

const unitLabels: Record<string, string> = {
  creators: '명',
  multiple: '배',
  percent: '%',
  rank: '위',
  units: '개',
  views: '회',
  votes: '표',
}

const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'UTC' })
const timestamp = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
})
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 3 })
const trackedRefreshMs = 6 * 60 * 60 * 1_000
type Observations = Exclude<TrackedTrendSnapshot, { status: 'unavailable' }>

function reconcileObservations(previous: Observations | undefined, incoming: Observations): Observations {
  return previous && Date.parse(previous.generatedAt) > Date.parse(incoming.generatedAt)
    ? { ...previous, stale: true }
    : incoming
}

function formatDate(value: string) {
  if (/^\d{4}-\d{2}$/.test(value)) return `${value.slice(0, 4)}년 ${Number(value.slice(5))}월`
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : date.format(parsed)
}

function formatWindow(value: string) {
  if (value.startsWith('week ending ')) return `${formatDate(value.slice(12))}까지 1주`
  const parts = value.split('/')
  return parts.map(formatDate).join(' ~ ')
}

function formatMetric(trend: TrackedTrend) {
  const amount = Number(trend.metricValue)
  const numeral = Number.isFinite(amount) ? number.format(amount) : trend.metricValue
  const suffix = trend.metricName === 'posts_growth_lower_bound' ? ' 초과' : ''
  return `${numeral}${unitLabels[trend.metricUnit] ?? trend.metricUnit}${suffix}`
}

function sourceName(url: string) {
  return new URL(url).hostname.replace(/^www\./, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTrackedTrendSnapshot(value: unknown, id: string): value is TrackedTrendSnapshot {
  if (!isRecord(value) || value.id !== id || typeof value.generatedAt !== 'string'
    || !Number.isFinite(Date.parse(value.generatedAt))) return false
  if (value.status === 'unavailable') return value.domestic === null
  if (value.status !== 'available' && value.status !== 'no-data') return false

  const domestic = value.domestic
  return isRecord(domestic) && typeof domestic.startDate === 'string' && typeof domestic.endDate === 'string'
    && Array.isArray(domestic.points) && domestic.points.every((point: unknown) => (
      isRecord(point) && typeof point.week === 'string'
      && (point.index === null || (typeof point.index === 'number' && point.index >= 0 && point.index <= 100))
    ))
}

function CandidateList() {
  return (
    <main className="site-shell tracked-page" id="main-content">
      <header className="tracked-header">
        <h1 className="tracked-title" tabIndex={-1}>트렌드 관측 목록</h1>
        <Link className="tracked-back" to="/">홈으로 돌아가기</Link>
        <p>후보 {trackedTrends.length}개의 해외 출처와 국내 검색 관심도를 확인해요.</p>
      </header>
      {groups.map(({ category, trends }) => (
        <section className="tracked-group" key={category} aria-labelledby={`observed-${category}`}>
          <h2 id={`observed-${category}`}>{topicLabels[category]}</h2>
          <ul className="tracked-list" role="list">
            {trends.map((trend) => (
              <li key={trend.id}>
                <Link to={`/observed/${trend.id}`}>
                  <strong>{trend.nameKo}</strong>
                  <span>{trend.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

function DomesticTracking({ trend }: { trend: TrackedTrend }) {
  const parseSnapshot = useCallback((value: unknown) => (
    isTrackedTrendSnapshot(value, trend.id) && value.status !== 'unavailable' ? value : undefined
  ), [trend.id])
  const { snapshot, refreshing, failed, refresh } = useRefreshingSnapshot(
    `/api/tracked-trends/${trend.id}`, parseSnapshot, reconcileObservations, trackedRefreshMs,
  )
  const status = refreshing
    ? '이 검색어의 국내 관심도를 불러오고 있어요.'
    : failed && snapshot
      ? '새 관측값을 불러오지 못해 지난 조회 결과를 보여드려요.'
      : failed
        ? '국내 검색 관심도를 지금 불러오지 못했어요.'
        : snapshot?.status === 'no-data'
          ? '이 기간에는 표시할 관측값이 없어요.'
          : '국내 검색 관심도를 불러왔어요.'

  return (
    <section className="tracked-section tracked-box" aria-labelledby="tracked-domestic">
      <h2 id="tracked-domestic">국내 주간 검색 관심도</h2>
      <p className="tracked-meta">
        네이버 데이터랩 · 최근 완료된 12주 · 검색어 <strong>{trend.keywordKo}</strong>
      </p>
      {snapshot && (
        <p className="tracked-meta">
          {snapshot.stale || failed ? '지난 조회' : '조회 시각'}{' '}
          <time dateTime={snapshot.generatedAt}>{timestamp.format(new Date(snapshot.generatedAt))}</time> (한국 시간)
        </p>
      )}
      <p className={!snapshot || failed ? 'tracked-status' : 'sr-only'} role="status">
        {status}
      </p>
      {failed && (
        <button type="button" className="tracked-retry" onClick={refresh} aria-disabled={refreshing}>다시 조회하기</button>
      )}
      {snapshot && (
        <>
          <InterestChart interest={snapshot.domestic} />
          <p className="tracked-meta">이 검색어는 조회 기간의 최고 관심도를 100으로 두고 환산해요.</p>
        </>
      )}
    </section>
  )
}

function CandidateDetail({ trend }: { trend: TrackedTrend }) {
  return (
    <main className="site-shell tracked-page tracked-detail" id="main-content">
      <header className="tracked-header">
        <h1 className="tracked-title" tabIndex={-1}>{trend.nameKo}</h1>
        <Link className="tracked-back" to="/observed">관측 목록으로 돌아가기</Link>
        <p>{trend.summary}</p>
      </header>

      <section className="tracked-section tracked-box" aria-labelledby="tracked-abroad">
        <h2 id="tracked-abroad">해외 관측 근거</h2>
        <p>{trend.evidenceFact}</p>
        <dl className="tracked-facts">
          <div><dt>관측 시장</dt><dd>{marketLabels[trend.observedMarket] ?? trend.observedMarket}</dd></div>
          <div><dt>관측 기간</dt><dd>{formatWindow(trend.signalWindow)}</dd></div>
          {trend.metricValue && (
            <div>
              <dt>{metricLabels[trend.metricName] ?? trend.metricName}</dt>
              <dd>{formatMetric(trend)}</dd>
            </div>
          )}
          <div><dt>자료 관측일</dt><dd><time dateTime={trend.observedAsOf}>{formatDate(trend.observedAsOf)}</time></dd></div>
          {trend.sourcePublicationDate && (
            <div><dt>출처 게시일</dt><dd><time dateTime={trend.sourcePublicationDate}>{formatDate(trend.sourcePublicationDate)}</time></dd></div>
          )}
        </dl>
        <a className="tracked-source" href={trend.sourceUrl}>해외 출처 보기 · {sourceName(trend.sourceUrl)}</a>
      </section>

      <DomesticTracking key={trend.id} trend={trend} />
    </main>
  )
}

export default function TrackedTrends() {
  const { id } = useParams()
  if (!id) return <CandidateList />

  const trend = findTrackedTrend(id)
  if (trend) return <CandidateDetail trend={trend} />

  return (
    <main className="site-shell tracked-page tracked-detail" id="main-content">
      <header className="tracked-header">
        <h1 className="tracked-title" tabIndex={-1}>관측 후보를 찾을 수 없어요</h1>
        <Link className="tracked-back" to="/observed">관측 목록으로 돌아가기</Link>
      </header>
    </main>
  )
}
