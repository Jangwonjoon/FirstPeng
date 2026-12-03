import { useLayoutEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, CircleAlert, LayoutGrid } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useForecastRecord } from './ForecastProvider'
import { DailyChart } from './GoogleTrendObservations'
import { googleTrendObservations } from './google-trends-observations'
import { InterestChart } from './LiveTrends'
import { forecastArt } from './forecast-art'
import type { ForecastEvidence, ForecastTrend } from './forecast-types'
import { formatObservedMarket } from './market-labels'
import {
  costLabels,
  predictionTrendId,
  rankTrends,
  remainLabel,
  stageLabels,
  timeLabels,
  topicLabels,
  useLabels,
  type RankedTrend,
} from './engine'
import './detail.css'

const stageOrder = ['before', 'soon', 'early', 'spread', 'peak'] as const
const savedKey = 'firstpeng.saved.v1'
const rankedTrends = rankTrends()

function readSavedTrends(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return []
  }
}

function RankChange({ delta }: { delta: RankedTrend['delta'] }) {
  if (delta === 'new') {
    return (
      <span>
        <span aria-hidden="true">신규</span>
        <span className="sr-only">새로 진입</span>
      </span>
    )
  }

  if (delta === 0) {
    return (
      <span>
        <span aria-hidden="true">–</span>
        <span className="sr-only">변동 없음</span>
      </span>
    )
  }

  const isRise = delta > 0
  return (
    <span className={isRise ? 'detail-rise' : 'detail-fall'}>
      <span aria-hidden="true">{isRise ? '▲' : '▼'} {Math.abs(delta)}</span>
      <span className="sr-only">{Math.abs(delta)}계단 {isRise ? '상승' : '하락'}</span>
    </span>
  )
}

function StageTrack({ stage }: { stage: RankedTrend['stage'] | null }) {
  const currentIndex = stage === null ? -1 : stageOrder.indexOf(stage)
  return (
    <div className="detail-stage">
      <p className="detail-forecast-label">한국 도착 단계</p>
      <ol className="detail-stage-track">
        {stageOrder.map((step, index) => (
          <li
            key={step}
            aria-current={step === stage ? 'step' : undefined}
            className={index < currentIndex ? 'detail-stage-past' : undefined}
          >
            <span className="detail-stage-bar" aria-hidden="true" />
            <span className="detail-stage-label">{stageLabels[step]}{step === stage && ' · 지금'}</span>
          </li>
        ))}
      </ol>
      {stage ? (
        <p className="detail-stage-compact" aria-hidden="true">{stageLabels[stage]} · 지금</p>
      ) : (
        <p className="detail-forecast-meta">도착 단계 미산정</p>
      )}
    </div>
  )
}

function ForecastPanel({ trend }: { trend: RankedTrend }) {
  const { landing, rank, delta, stage, remain, ratio } = trend
  const isRange = typeof remain === 'object'
  return (
    <div className="detail-forecast-group">
      <section className="detail-forecast" data-tour="forecast" aria-label="상륙 예보">
        <div className="detail-forecast-data">
          <div>
            <p className="detail-forecast-label">상륙 지수</p>
            <p className="detail-forecast-num">{landing}</p>
            <p className="detail-forecast-meta">종합 {rank}위 · <RankChange delta={delta} /></p>
          </div>
          <div>
            <p className="detail-forecast-label">남은 기회</p>
            <p className={isRange ? 'detail-forecast-num detail-forecast-opportunity' : 'detail-forecast-opportunity detail-forecast-message'}>
              {remainLabel(remain)}
            </p>
            <p className="detail-forecast-meta">비슷한 과거 사례 기준</p>
          </div>
        </div>
        <StageTrack stage={stage} />
        <p className="detail-forecast-explanation">
          국내 관심도가 해외의 {Math.round(ratio * 100)}%까지 올라왔어요
        </p>
      </section>
      <p className="detail-note">
        <CircleAlert size={17} strokeWidth={1.8} aria-hidden="true" />
        <span>상륙 지수는 성공 확률이 아니에요. 트렌드끼리 비교하는 상대적인 우선순위 점수예요.</span>
      </p>
    </div>
  )
}

function FactorList({ trend }: { trend: RankedTrend }) {
  return (
    <section className="detail-section" aria-labelledby="detail-factors">
      <h2 id="detail-factors" data-tour="factors">왜 {trend.landing}점인가요</h2>
      <ul className="detail-factors">
        {trend.factorBreakdown.map(({ key, label, weight, score, note }) => (
          <li key={key}>
            <div className="detail-factor-label">
              <p><strong>{label}</strong> <span>· {weight}%</span></p>
              <strong className="detail-factor-score">{score}</strong>
            </div>
            <div className="detail-factor-track" aria-hidden="true">
              <span style={{ width: `${score}%` }} />
            </div>
            <p className="detail-factor-note">{note}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

const graphWidth = 360
const graphHeight = 160
const axisScores = [100, 75, 50, 25, 0]

function chartPoints(series: readonly number[]) {
  return series.map((value, index) => (
    `${index * graphWidth / (series.length - 1)},${graphHeight * (1 - value / 100)}`
  )).join(' ')
}

function LegacyInterestChart({ trend }: { trend: RankedTrend }) {
  const { overseas, domestic, ratio } = trend
  const latestOverseas = overseas.at(-1)
  const latestDomestic = domestic.at(-1)
  const ratioText = Math.round(ratio * 100)
  return (
    <section className="detail-section" aria-labelledby="detail-interest">
      <h2 id="detail-interest">해외 vs 국내 관심도</h2>
      <figure className="detail-chart">
        <div className="detail-chart-key">
          <div className="detail-chart-legend">
            <span className="detail-chart-overseas"><i aria-hidden="true" /> 해외</span>
            <span className="detail-chart-domestic"><i aria-hidden="true" /> 국내</span>
          </div>
          <p>최근 12주 · 예시</p>
        </div>
        <div className="detail-chart-area">
          <div className="detail-chart-axis" aria-hidden="true">
            {axisScores.map((score) => <span key={score}>{score}</span>)}
          </div>
          <svg
            className="detail-chart-svg"
            role="img"
            aria-label={`최근 12주 관심도 예시. 해외 ${overseas[0]}에서 ${latestOverseas}, 국내 ${domestic[0]}에서 ${latestDomestic}. 마지막 주 국내 관심도는 해외의 ${ratioText}%예요.`}
            viewBox={`0 0 ${graphWidth} ${graphHeight}`}
            preserveAspectRatio="none"
          >
            {axisScores.map((score) => {
              const y = graphHeight * (1 - score / 100)
              return <line key={score} x1={0} y1={y} x2={graphWidth} y2={y} vectorEffect="non-scaling-stroke" className="detail-chart-guide" />
            })}
            <polyline points={chartPoints(overseas)} vectorEffect="non-scaling-stroke" className="detail-chart-overseas-line" />
            <polyline points={chartPoints(domestic)} vectorEffect="non-scaling-stroke" className="detail-chart-domestic-line" />
          </svg>
          <div className="detail-chart-weeks" aria-hidden="true">
            <span>1주</span><span>4주</span><span>8주</span><span>12주</span>
          </div>
        </div>
        <figcaption className="detail-chart-summary">
          해외 관심도는 12주 동안 {overseas[0]}점에서 {latestOverseas}점으로, 국내는 {domestic[0]}점에서 {latestDomestic}점으로 바뀌었어요.
          지금 국내 관심도는 해외의 {ratioText}% 수준이에요.
        </figcaption>
      </figure>
    </section>
  )
}

function PastCaseTimeline({ trend }: { trend: RankedTrend }) {
  const { pastCase, elapsedMonths, lagMonths, remain } = trend
  const isPredictionTrend = trend.id === predictionTrendId
  return (
    <section className="detail-section" aria-labelledby="detail-case">
      <h2 id="detail-case">비슷한 과거 사례</h2>
      <div className="detail-card detail-case-card">
        <h3>{pastCase.name}</h3>
        {pastCase.steps.length > 0 && (
          <ol className="detail-timeline">
            {pastCase.steps.map(({ when, label, desc }, index) => (
              <li key={`${when}-${label}`} className={index === 1 ? 'detail-timeline-key' : undefined}>
                <p className="detail-timeline-date">{when} · {label}</p>
                <p>{desc}</p>
              </li>
            ))}
          </ol>
        )}
        <p className="detail-case-note">
          해외 급상승 → 국내 확산 약 <strong>{lagMonths}개월</strong>, 지금{' '}
          <strong>{isPredictionTrend ? `${elapsedMonths - 1}~${elapsedMonths}` : elapsedMonths}개월째</strong> →{' '}
          {typeof remain === 'object' && '남은 기회 '}<strong>{remainLabel(remain)}</strong>{' '}
          <span>(예시 계산)</span>
        </p>
      </div>
    </section>
  )
}

function UseCard({ trend }: { trend: RankedTrend }) {
  const { uses, difficulty, time, cost, people, needs, triedCount } = trend
  return (
    <section className="detail-section" data-tour="use" aria-labelledby="detail-use">
      <h2 id="detail-use">써먹기 카드</h2>
      <div className="detail-card detail-use-card">
        <ul className="detail-use-chips" aria-label="활용 목적">
          {uses.map((use) => <li key={use}>{useLabels[use]}</li>)}
        </ul>
        <dl className="detail-use-facts">
          <div>
            <dt>난이도</dt>
            <dd className="detail-difficulty">
              <span className="detail-difficulty-dots" aria-hidden="true">{'●'.repeat(difficulty)}{'○'.repeat(5 - difficulty)}</span>
              <span>{difficulty} / 5</span>
            </dd>
          </div>
          <div><dt>첫 버전까지</dt><dd>{timeLabels[time]}</dd></div>
          <div><dt>초기 비용</dt><dd>{costLabels[cost]}</dd></div>
          <div><dt>인원</dt><dd>{people}</dd></div>
        </dl>
        <p><strong>필요한 것</strong> {needs}</p>
        <p className="detail-use-review">
          {triedCount ? `해봤어요 ${triedCount}명 후기로 보정` : '난이도 기준표로 추정했어요'} · 예시
        </p>
      </div>
    </section>
  )
}

function DetailActions({
  trendId, homeSearch, pollTrendId,
}: { trendId: string; homeSearch: string; pollTrendId?: string }) {
  const [saved, setSaved] = useState(() => readSavedTrends().includes(trendId))
  const [message, setMessage] = useState('')
  const homeParams = new URLSearchParams(homeSearch)
  if (pollTrendId) homeParams.set('poll', pollTrendId)
  else homeParams.delete('poll')

  function toggleSaved() {
    const nextSaved = !saved
    const savedTrends = new Set(readSavedTrends())
    if (nextSaved) savedTrends.add(trendId)
    else savedTrends.delete(trendId)

    try {
      localStorage.setItem(savedKey, JSON.stringify([...savedTrends]))
      setSaved(nextSaved)
      setMessage(nextSaved ? '이 트렌드를 저장했어요.' : '저장을 해제했어요.')
    } catch {
      setMessage('이 브라우저에서는 트렌드를 저장할 수 없어요.')
    }
  }

  return (
    <div>
      <div className="detail-actions">
        <button
          type="button"
          className="detail-save"
          data-saved={saved}
          onClick={toggleSaved}
        >
          <Bookmark size={18} strokeWidth={1.8} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
          {saved ? '저장 해제하기' : '저장하기'}
        </button>
        <Link className="detail-predict" to={{ pathname: '/', search: homeParams.toString(), hash: '#prediction' }}>
          {pollTrendId ? '예측에 참여하기' : '오늘의 예측 보기'}
        </Link>
      </div>
      <p role="status" className={message ? 'detail-action-status' : 'sr-only'}>{message}</p>
    </div>
  )
}

function LabEntry() {
  return (
    <Link className="detail-lab-entry" to="/lab">
      <img src="/mascot/peng-lab.png" alt="" width={64} height={64} loading="lazy" />
      <span className="detail-lab-copy">
        <span className="detail-lab-label">검증 LAB</span>
        <strong>이 트렌드로 메뉴를 만들었다면?</strong>
        <span>출시 전에 실제 소비자 30명의 반응을 받아보세요</span>
      </span>
    </Link>
  )
}

function LegacyDetail({ trend, homeSearch }: { trend: RankedTrend; homeSearch: string }) {
  return (
    <main id="main-content" className="site-shell detail-page">
      <header className="detail-hero">
        <h1 tabIndex={-1}>{trend.name}</h1>
        <Link className="detail-back" to={{ pathname: '/', search: homeSearch }}>
          <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" /> 뒤로
        </Link>
        <div className="detail-hero-art">
          <img src={`/trends/${trend.id}.webp`} alt="" width={380} height={337} />
        </div>
        <p className="detail-hero-meta">
          <span>{trend.origin} · {topicLabels[trend.topic]}</span>
          <span className="detail-example">보관된 예시 예보</span>
        </p>
        <p className="detail-hero-summary">{trend.summary}</p>
      </header>
      <p className="detail-note">
        <CircleAlert size={17} strokeWidth={1.8} aria-hidden="true" />
        <span>이전에 제공한 데모 예보예요. 최근 관측과 산정된 예보는 홈에서 확인할 수 있어요.</span>
      </p>

      <ForecastPanel trend={trend} />
      <FactorList trend={trend} />
      <LegacyInterestChart trend={trend} />
      <PastCaseTimeline trend={trend} />
      <UseCard trend={trend} />

      <section className="detail-section" aria-labelledby="detail-risks">
        <h2 id="detail-risks">위험 요인</h2>
        <ul className="detail-risks">
          {trend.risks.map((risk) => <li key={risk}>{risk}</li>)}
        </ul>
      </section>

      <LabEntry />
      <DetailActions key={trend.id} trendId={trend.id} homeSearch={homeSearch} />
    </main>
  )
}

const observationDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' })
const sourceNumber = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const attachedSearchHistory = {
  'cur-no-bake-dessert': googleTrendObservations[0],
  'cur-star-patch': googleTrendObservations[1],
} as const
const researchMetricLabels: Record<string, string> = {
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
const researchMetricUnits: Record<string, string> = {
  creators: '명', multiple: '배', percent: '%', rank: '위', units: '개', views: '회', votes: '표',
}

function formatObservationDate(value: string) {
  if (/^\d{4}$/.test(value)) return `${value}년`
  if (/^\d{4}-\d{2}$/.test(value)) return `${value.slice(0, 4)}년 ${Number(value.slice(5))}월`
  const instant = Date.parse(value)
  return Number.isFinite(instant) ? observationDate.format(instant) : value
}

function EvidenceList({ evidence }: { evidence: readonly ForecastEvidence[] }) {
  return (
    <ul className="detail-source-list" role="list">
      {evidence.map(({ kind, title, url, observedAt, publishedAt, metricLabel, metricValue, metricUnit, note }) => (
        <li key={`${kind}:${title}:${url}:${observedAt}`}>
          <a className="detail-source-link" href={url}>{title}</a>
          {metricLabel && metricValue && (
            <p>
              <strong>{kind === 'research' ? researchMetricLabels[metricLabel] ?? '출처 지표' : metricLabel}</strong>{' '}
              {metricValue}{metricUnit && (kind === 'research' ? researchMetricUnits[metricUnit] ?? '' : ` ${metricUnit}`)}
              {metricLabel === 'posts_growth_lower_bound' && ' 초과'}
            </p>
          )}
          {note && <p>{note}</p>}
          {observedAt && <p>관측일 <time dateTime={observedAt}>{formatObservationDate(observedAt)}</time></p>}
          {publishedAt && publishedAt !== observedAt && (
            <p>게시일 <time dateTime={publishedAt}>{formatObservationDate(publishedAt)}</time></p>
          )}
        </li>
      ))}
    </ul>
  )
}

function LiveForecastPanel({ trend }: { trend: ForecastTrend }) {
  const { landing, coverage, rank, delta, stage, stageReason, remain } = trend
  return (
    <div className="detail-forecast-group">
      <section className="detail-forecast" data-tour="forecast" aria-label="상륙 예보">
        <div className="detail-forecast-data">
          <div>
            <p className="detail-forecast-label">상륙 지수</p>
            <p className={landing === null ? 'detail-forecast-message' : 'detail-forecast-num'}>
              {landing ?? '미산정'}
            </p>
            <p className="detail-forecast-meta">
              {rank === null ? '순위 미산정' : `종합 ${rank}위`}
              {rank !== null && delta !== null && <> · <RankChange delta={delta} /></>}
            </p>
            <p className="detail-forecast-meta">근거 확보 가중치 {sourceNumber.format(coverage)}%</p>
          </div>
          <div>
            <p className="detail-forecast-label">남은 기회</p>
            <p className={`detail-forecast-opportunity ${remain ? 'detail-forecast-num' : 'detail-forecast-message'}`}>
              {remain ? `${remain.from}~${remain.to}개월` : '미산정'}
            </p>
            <p className="detail-forecast-meta">
              {remain ? '확인된 과거 사례의 시차 기준' : '비교 가능한 시차 근거가 필요해요'}
            </p>
          </div>
        </div>
        <StageTrack stage={stage} />
        <p className="detail-forecast-explanation">{stageReason}</p>
      </section>
      <p className="detail-note">
        <CircleAlert size={17} strokeWidth={1.8} aria-hidden="true" />
        <span>상륙 지수는 트렌드끼리 비교하는 상대적인 우선순위 점수예요. 점수를 매길 근거가 부족한 항목은 미산정으로 보여드려요.</span>
      </p>
    </div>
  )
}

function LiveFactorList({ trend }: { trend: ForecastTrend }) {
  const title = trend.landing === null ? '상륙 지수의 근거' : `왜 ${trend.landing}점인가요`
  return (
    <section className="detail-section" aria-labelledby="detail-factors">
      <h2 id="detail-factors" data-tour="factors">{title}</h2>
      <ul className="detail-factors" role="list">
        {trend.factors.map(({ key, label, weight, score, points, method, proxy, evidence }) => (
          <li key={key}>
            <div className="detail-factor-label">
              <p><strong>{label}</strong> <span>· {weight}%</span></p>
              <strong className={score === null ? 'detail-factor-unknown' : 'detail-factor-score'}>
                {score ?? '미산정'}
              </strong>
            </div>
            {score !== null && (
              <div className="detail-factor-track" aria-hidden="true"><span style={{ width: `${score}%` }} /></div>
            )}
            <p className="detail-factor-note">
              {proxy && <strong>간접 지표 · </strong>}
              {method}
              {points !== null && <span> · 가중 반영 {sourceNumber.format(points)}점</span>}
            </p>
            {evidence.length > 0 && <EvidenceList evidence={evidence} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

function LiveInterest({ trend }: { trend: ForecastTrend }) {
  const daily = attachedSearchHistory[trend.id as keyof typeof attachedSearchHistory]
  return (
    <section className="detail-section" aria-labelledby="detail-interest">
      <h2 id="detail-interest">해외·국내 관심도</h2>
      <div className="detail-chart">
        <h3>해외 검색 동향</h3>
        {trend.overseas.length > 0 ? (
          <ul className="detail-source-list" role="list">
            {trend.overseas.map(({ geo, title, searchVolume, publishedAt, sourceUrl, fetchedAt }) => (
              <li key={`${geo}:${title}`}>
                <a className="detail-source-link" href={sourceUrl}>{formatObservedMarket(geo)} · {title}</a>
                <p>{searchVolume ? `검색량 ${searchVolume} · ` : ''}Google Trending Now</p>
                {publishedAt && <p>게시일 {formatObservationDate(publishedAt)}</p>}
                <p>수집일 <time dateTime={fetchedAt}>{formatObservationDate(fetchedAt)}</time></p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="detail-factor-note">Google Trending Now에서 같은 검색어의 급상승 기록을 확인하지 못했어요.</p>
        )}
        {!daily && <p className="detail-factor-note">같은 기간의 해외 검색 시계열은 확인되지 않았어요.</p>}
      </div>

      <div className="detail-chart">
        <h3>국내 주간 검색 관심도</h3>
        <p className="detail-factor-note">네이버 데이터랩 · 이 검색어의 조회 기간 안에서 최고 관심도를 100으로 환산해요.</p>
        {trend.koreanKeyword && <p className="detail-factor-note">검색어 <strong>{trend.koreanKeyword}</strong></p>}
        {trend.domestic ? <InterestChart interest={trend.domestic} /> : (
          <p className="detail-factor-note">국내 주간 관측을 확인할 수 없어요.</p>
        )}
        <a className="detail-source-link" href="https://datalab.naver.com/keyword/trendSearch.naver">네이버 데이터랩</a>
      </div>

      {daily && (
        <div className="detail-observation-series">
          {daily.series.map((series) => (
            <div className="detail-chart" key={series.geo}>
              <h3>{series.market} · Google Trends 일별 관심도</h3>
              <p className="detail-factor-note">검색어 <strong>{series.keyword}</strong></p>
              <p className="detail-factor-note">
                <time dateTime={series.startDate}>{formatObservationDate(series.startDate)}</time>
                {' ~ '}
                <time dateTime={series.endDate}>{formatObservationDate(series.endDate)}</time>
              </p>
              <DailyChart series={series} />
              <a className="detail-source-link" href={series.sourceUrl}>Google Trends 출처 보기</a>
            </div>
          ))}
        </div>
      )}
      <p className="detail-chart-summary">
        각 관심도는 지역·검색어·조회 범위에 따라 따로 환산돼요. 출처별 그래프에서 해당 검색어의 흐름을 확인할 수 있어요.
      </p>
    </section>
  )
}

function LiveHistory({ trend }: { trend: ForecastTrend }) {
  const history = trend.history
  return (
    <section className="detail-section" aria-labelledby="detail-case">
      <h2 id="detail-case">비슷한 과거 사례</h2>
      <div className="detail-card detail-case-card">
        {history ? (
          <>
            <h3>{history.name}</h3>
            <ol className="detail-timeline">
              {([
                [history.overseasSurgeAt, '과거 사례의 해외 급상승'],
                [history.koreaSurgeAt, '과거 사례의 국내 확산'],
                [history.candidateOverseasSurgeAt, '이번 트렌드의 해외 급상승'],
              ] as const).map(([when, label]) => (
                <li key={label}>
                  <p className="detail-timeline-date"><time dateTime={when}>{formatObservationDate(when)}</time></p>
                  <p>{label}</p>
                </li>
              ))}
            </ol>
            <p className="detail-factor-note">{history.notes}</p>
            <p className="detail-case-note">
              확인된 확산 시차 <strong>{sourceNumber.format(history.lagMonths)}개월</strong>
              {' · '}이번 트렌드의 경과 기간 <strong>{sourceNumber.format(history.elapsedMonths)}개월</strong>
            </p>
            <a className="detail-source-link" href={history.url}>과거 사례 출처 보기</a>
          </>
        ) : (
          <>
            <p>해외 급상승 시점과 국내 확산 시점을 같은 기준으로 확인한 유사 사례가 아직 없어요.</p>
            <p className="detail-case-note">관측 날짜가 확인되면 사례별 확산 시차를 표시해요.</p>
          </>
        )}
      </div>
    </section>
  )
}

function LiveUseCard({ trend }: { trend: ForecastTrend }) {
  const uses = trend.uses ?? []
  return (
    <section className="detail-section" data-tour="use" aria-labelledby="detail-use">
      <h2 id="detail-use">써먹기 카드</h2>
      <div className="detail-card detail-use-card">
        {uses.length > 0 && (
          <ul className="detail-use-chips" aria-label="활용 아이디어">
            {uses.map((use) => <li key={use}>{useLabels[use]}</li>)}
          </ul>
        )}
        {trend.applicationHypothesis ? (
          <p><strong>활용 가설</strong> {trend.applicationHypothesis}</p>
        ) : (
          <p>활용 준비에 필요한 조건은 아직 확인되지 않았어요.</p>
        )}
        <dl className="detail-use-facts">
          <div><dt>난이도</dt><dd>미확인</dd></div>
          <div><dt>첫 버전까지</dt><dd>{trend.time === null ? '미확인' : timeLabels[trend.time]}</dd></div>
          <div><dt>초기 비용</dt><dd>{trend.cost === null ? '미확인' : costLabels[trend.cost]}</dd></div>
          <div><dt>인원</dt><dd>미확인</dd></div>
        </dl>
      </div>
    </section>
  )
}

function LiveHeroArt({ topic }: { topic: ForecastTrend['topic'] }) {
  if (!topic) {
    return (
      <div className="detail-hero-art detail-hero-art-placeholder" aria-hidden="true">
        <LayoutGrid size={40} strokeWidth={1.6} />
      </div>
    )
  }

  return (
    <figure className="detail-hero-art detail-hero-art-reference">
      <img
        src={`/trends/${forecastArt[topic]}.webp`}
        alt={`${topicLabels[topic]} 카테고리 참고 이미지`}
        width={380}
        height={337}
      />
      <figcaption aria-hidden="true">카테고리 참고 이미지</figcaption>
    </figure>
  )
}

function LiveDetail({ trend, archived, homeSearch }: { trend: ForecastTrend; archived: boolean; homeSearch: string }) {
  const market = trend.origin ?? trend.observedMarket
  const place = market ? formatObservedMarket(market) : null
  const heading = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [trend.id])

  return (
    <main id="main-content" className="site-shell detail-page">
      <header className="detail-hero">
        <h1 ref={heading} tabIndex={-1}>{trend.name}</h1>
        <Link className="detail-back" to={{ pathname: '/', search: homeSearch }}>
          <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" /> 뒤로
        </Link>
        <LiveHeroArt topic={trend.topic} />
        <p className="detail-hero-meta">
          {(place || trend.topic) && <span>{[place, trend.topic ? topicLabels[trend.topic] : null].filter(Boolean).join(' · ')}</span>}
          <span className="detail-example">{archived ? '이전 관측 예보' : '관측 기반 예보'}</span>
        </p>
        <p className="detail-hero-summary">{trend.summary}</p>
      </header>

      <LiveForecastPanel trend={trend} />
      <LiveFactorList trend={trend} />
      <LiveInterest trend={trend} />
      {trend.evidence.length > 0 && (
        <section className="detail-section" aria-labelledby="detail-sources">
          <h2 id="detail-sources">관측 출처</h2>
          <div className="detail-card"><EvidenceList evidence={trend.evidence} /></div>
        </section>
      )}
      <LiveHistory trend={trend} />
      <LiveUseCard trend={trend} />
      <section className="detail-section" aria-labelledby="detail-risks">
        <h2 id="detail-risks">위험 요인</h2>
        {trend.riskHypothesis ? (
          <p><strong>검토할 가설</strong> {trend.riskHypothesis}</p>
        ) : (
          <p>실제 판매·이용 결과에 영향을 주는 위험 요인은 아직 확인되지 않았어요.</p>
        )}
      </section>

      <LabEntry />
      <DetailActions key={trend.id} trendId={trend.id} homeSearch={homeSearch} pollTrendId={archived ? undefined : trend.id} />
    </main>
  )
}

export default function Detail() {
  const { id } = useParams()
  const location = useLocation()
  const homeSearch = typeof location.state?.homeSearch === 'string' ? location.state.homeSearch : ''
  const { trend, archived, loading, failed, refresh } = useForecastRecord(id)
  const legacy = rankedTrends.find((item) => item.id === id)

  if (trend) return <LiveDetail trend={trend} archived={archived} homeSearch={homeSearch} />
  if (legacy) return <LegacyDetail trend={legacy} homeSearch={homeSearch} />

  const title = loading ? '트렌드 정보를 불러오고 있어요'
    : failed ? '트렌드 정보를 불러오지 못했어요' : '트렌드를 찾을 수 없어요'
  return (
    <main id="main-content" className="site-shell detail-page detail-missing">
      <h1 tabIndex={-1}>{title}</h1>
      <Link className="detail-back" to={{ pathname: '/', search: homeSearch }}>
        <ChevronLeft size={20} strokeWidth={1.8} aria-hidden="true" /> 뒤로
      </Link>
      {failed && !loading && (
        <button type="button" className="detail-retry" onClick={() => void refresh()}>다시 불러오기</button>
      )}
    </main>
  )
}
