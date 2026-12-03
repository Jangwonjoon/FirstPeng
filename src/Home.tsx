import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  LayoutGrid,
  Megaphone,
  Shirt,
  Soup,
  Sparkles,
  Sprout,
  SquarePlay,
} from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { stageLabels, topicLabels, topics } from './engine/labels'
import type { Category, PollChoice } from './engine/types'
import { useForecast } from './ForecastProvider'
import { forecastArt } from './forecast-art'
import type { ForecastTrend } from './forecast-types'
import { formatObservedMarket } from './market-labels'
import LiveTrends from './LiveTrends'
import GoogleTrendObservations from './GoogleTrendObservations'
import MatchPanel from './MatchPanel'
import './home.css'

const pollStorageKey = 'firstpeng.poll.v1'
const GoogleTrendingNow = lazy(() => import('./GoogleTrendingNow'))
const ResearchArchive = lazy(() => import('./ResearchArchive'))

const categoryIcons = {
  all: LayoutGrid,
  food: Soup,
  fashion: Shirt,
  life: Sprout,
  it: Sparkles,
  meme: SquarePlay,
  mkt: Megaphone,
}

const forecastTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
})

const voteOptions = [
  { choice: 'up', label: '뜬다' },
  { choice: 'down', label: '안 뜬다' },
] as const

function readChoices(): Record<string, PollChoice> {
  try {
    const saved = localStorage.getItem(pollStorageKey)
    const parsed: unknown = saved ? JSON.parse(saved) : null
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed).filter(([, choice]) => choice === 'up' || choice === 'down'))
      : {}
  } catch {
    return {}
  }
}

function CategoryRail({
  selected,
  onSelect,
}: {
  selected: Category
  onSelect: (category: Category) => void
}) {
  return (
    <div className="home-topics" role="group" aria-label="트렌드 카테고리">
      {topics.map(({ id, label }) => {
        const Icon = categoryIcons[id]
        return (
          <button
            key={id}
            className="home-topic"
            type="button"
            aria-pressed={selected === id}
            onClick={() => onSelect(id)}
          >
            <span className={`home-topic-icon home-topic-${id}`} aria-hidden="true">
              <Icon size={23} strokeWidth={1.8} />
            </span>
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

function TrendImage({ trend, className }: { trend: ForecastTrend; className: string }) {
  const isHero = className === 'home-pick-art'
  const artwork = trend.topic ? forecastArt[trend.topic] : undefined
  return (
    <span className={`${className} home-topic-${trend.topic ?? 'all'}`}>
      {artwork && trend.topic ? (
        <img
          alt={isHero ? `${topicLabels[trend.topic]} 카테고리 참고 이미지` : ''}
          src={`/trends/${artwork}.webp`}
          loading={isHero ? 'eager' : 'lazy'}
          onError={(event) => { event.currentTarget.hidden = true }}
        />
      ) : <LayoutGrid size={isHero ? 40 : 20} strokeWidth={1.6} aria-hidden="true" />}
    </span>
  )
}

function StageChip({ stage, tourTarget }: { stage: ForecastTrend['stage']; tourTarget?: boolean }) {
  return (
    <span className={`home-stage home-stage-${stage ?? 'unknown'}`} data-tour={tourTarget ? 'stage' : undefined}>
      {stage ? stageLabels[stage] : '단계 미확인'}
    </span>
  )
}

function Opportunity({ remain }: { remain: ForecastTrend['remain'] }) {
  return (
    <span>남은 기회 <strong className="home-opportunity-number">{remain ? `${remain.from}~${remain.to}개월` : '미확인'}</strong></span>
  )
}

function PickCard({ trend, entry, notice, homeSearch }: { trend?: ForecastTrend; entry: boolean; notice: string; homeSearch: string }) {
  const market = trend?.origin ? formatObservedMarket(trend.origin)
    : trend?.observedMarket ? `관측 시장 ${formatObservedMarket(trend.observedMarket)}` : '발생 지역 미확인'
  const badge = trend?.rank === null ? '지금 주목할 트렌드' : entry ? '지금 들어가기 좋은 1위' : '지금 주목할 1위'

  return (
    <section className="home-pick" aria-labelledby="home-pick-title" data-tour="pick">
      {trend ? <Link className="home-pick-link" to={`/trend/${trend.id}`} state={{ homeSearch }}>
        <div className="home-pick-image">
          <TrendImage trend={trend} className="home-pick-art" />
          <h2 id="home-pick-title" className="home-pick-badge">{badge}</h2>
          {trend.topic && <span className="home-pick-image-note">카테고리 참고 이미지</span>}
        </div>
        <div className="home-pick-body">
          <div className="home-pick-summary">
            <div className="home-pick-info">
              <p className="home-meta">
                {market}
                {' · '}{trend.topic ? topicLabels[trend.topic] : '카테고리 미확인'}
                {' · '}{trend.rank === null ? '종합 순위 미확인' : `종합 ${trend.rank}위`}
              </p>
              <p className="home-pick-name">{trend.name}</p>
            </div>
            <div className="home-pick-score">
              <span className="home-meta">상륙 지수</span>
              {trend.landing === null ? <b className="home-meta">미확인</b> : <strong>{trend.landing}</strong>}
              {trend.landing !== null && <span className="home-meta home-weight">반영 가중치 {trend.coverage}%</span>}
            </div>
          </div>
          <div className="home-pick-opportunity">
            <StageChip stage={trend.stage} />
            <Opportunity remain={trend.remain} />
            <ChevronRight size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>
      </Link> : (
        <div className="home-pick-link home-pick-placeholder">
          <h2 id="home-pick-title" className="home-pick-badge">오늘의 추천</h2>
          <p className="home-meta">{notice}</p>
        </div>
      )}
    </section>
  )
}

function RankChange({ delta }: { delta: ForecastTrend['delta'] }) {
  if (delta === null) {
    return <span className="home-delta home-delta-flat"><span className="sr-only">순위 변동 </span>미확인</span>
  }
  if (delta === 'new') {
    return <span className="home-delta">신규</span>
  }
  if (!delta) {
    return (
      <span className="home-delta home-delta-flat">
        <span aria-hidden="true">–</span>
        <span className="sr-only">변동 없음</span>
      </span>
    )
  }

  const direction = delta > 0 ? 'rise' : 'fall'
  const steps = Math.abs(delta)
  return (
    <span className={`home-delta home-delta-${direction}`}>
      <span aria-hidden="true">{direction === 'rise' ? '▲' : '▼'} {steps}</span>
      <span className="sr-only">{steps}계단 {direction === 'rise' ? '상승' : '하락'}</span>
    </span>
  )
}

function RankList({
  trends,
  categoryLabel,
  homeSearch,
  notice,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  trends: readonly ForecastTrend[]
  categoryLabel?: string
  homeSearch: string
  notice: string
  updatedAt?: string
  refreshing: boolean
  onRefresh: () => Promise<void>
}) {
  const date = updatedAt ? new Date(updatedAt) : undefined
  const updatedLabel = date && Number.isFinite(date.getTime()) ? forecastTime.format(date) : undefined

  return (
    <section className="home-ranking" aria-labelledby="home-rank-title">
      <div className="home-rank-header">
        <div>
          <h2 id="home-rank-title" className="home-section-title" data-tour={trends.length === 0 ? 'stage' : undefined}>
            한국 상륙 예상 TOP <span className="home-top-five">5</span><span className="home-top-ten">10</span>
          </h2>
          <p className="home-meta">확인된 관측값으로 계산한 순위예요.</p>
        </div>
        <span className="home-meta home-rank-score-label" aria-hidden="true">상륙 지수</span>
      </div>
      <div className="home-rank-update">
        {updatedLabel && <p className="home-meta">마지막 확인 <time dateTime={updatedAt}>{updatedLabel}</time> (한국 시간)</p>}
        <button
          type="button"
          className="home-rank-refresh"
          aria-label="예보 새로고침"
          aria-disabled={refreshing}
          onClick={() => { if (!refreshing) void onRefresh() }}
        >
          {refreshing ? '확인 중' : '새로고침'}
        </button>
      </div>
      {categoryLabel && (
        <p className="home-filter-note">
          {categoryLabel} 트렌드만 보는 중이에요. 순위는 전체 기준이에요.
        </p>
      )}
      {trends.length === 0 && <p className="home-filter-note" role="status">{notice}</p>}
      <ol className="home-rank-list" role="list">
        {trends.slice(0, 10).map((trend, index) => (
          <li key={trend.id} value={trend.rank ?? undefined}>
            <Link to={`/trend/${trend.id}`} state={{ homeSearch }} className="home-rank-row">
              <span className={`home-rank-position${trend.rank === 1 ? ' home-rank-top' : ''}`}>
                {trend.rank}<span className="sr-only">위</span>
              </span>
              <TrendImage trend={trend} className="home-rank-image" />
              <span className="home-rank-info">
                <strong className="home-rank-name">{trend.name}</strong>
                <span className="home-rank-opportunity">
                  <StageChip stage={trend.stage} tourTarget={index === 0} />
                  <Opportunity remain={trend.remain} />
                </span>
              </span>
              <span className="home-rank-values">
                {trend.landing === null ? <b className="home-meta">미확인</b> : (
                  <strong className="home-rank-score"><span className="sr-only">상륙 지수 </span>{trend.landing}</strong>
                )}
                {trend.landing !== null && <span className="home-meta home-weight">반영 가중치 {trend.coverage}%</span>}
                <RankChange delta={trend.delta} />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}

function PredictionCard({
  trend,
  notice,
  vote,
  onVote,
}: {
  trend?: ForecastTrend
  notice: string
  vote?: PollChoice
  onVote: (choice: PollChoice) => void
}) {
  const [changingId, setChangingId] = useState<string>()
  const nextControl = useRef<HTMLButtonElement>(null)
  const shouldMoveFocus = useRef(false)
  const showResults = Boolean(vote && trend && changingId !== trend.id)

  useEffect(() => {
    if (shouldMoveFocus.current) {
      nextControl.current?.focus({ preventScroll: true })
      shouldMoveFocus.current = false
    }
  }, [showResults])

  function choose(choice: PollChoice) {
    shouldMoveFocus.current = true
    onVote(choice)
    setChangingId(undefined)
  }

  function chooseAgain() {
    shouldMoveFocus.current = true
    setChangingId(trend?.id)
  }

  return (
    <section
      id="prediction"
      className="home-prediction"
      data-tour="poll"
      tabIndex={-1}
      aria-labelledby="prediction-title"
    >
      <div className="home-prediction-top">
        <p className="home-prediction-label">오늘의 예측</p>
        {trend && <p className="home-meta">내 선택은 이 기기에 저장돼요.</p>}
      </div>
      <div className="home-prediction-copy">
        <div>
          <h2 id="prediction-title">{trend ? `${trend.name}, 한국에서도 뜰까요?` : '예측할 트렌드를 기다리고 있어요'}</h2>
          <p>{trend ? '앞으로 3개월 안에 한국에서 유행할까요?' : notice}</p>
        </div>
        <img src="/mascot/peng-predict.png" width="76" height="76" alt="" />
      </div>
      {trend && <div>
        <div aria-live="polite" aria-atomic="true">
          {showResults && (
            <p className="home-result-mine">
              <span aria-hidden="true">✓ </span>내 선택 · <strong>{voteOptions.find(({ choice }) => choice === vote)?.label}</strong>
            </p>
          )}
        </div>
        {showResults ? (
          <button className="home-vote-reset" ref={nextControl} type="button" onClick={chooseAgain}>
            다시 고르기
          </button>
        ) : (
          <div className="home-vote-options" role="group" aria-label="예측 선택">
            {voteOptions.map(({ choice, label }, index) => (
              <button
                key={choice}
                ref={index === 0 ? nextControl : undefined}
                type="button"
                onClick={() => choose(choice)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>}
    </section>
  )
}

function HomeBanners({ matchOpen, toggleMatch }: { matchOpen: boolean; toggleMatch: () => void }) {
  return (
    <div className="home-banners">
      <button
        type="button"
        className="home-banner home-banner-custom"
        aria-controls="match-panel"
        aria-expanded={matchOpen}
        aria-labelledby="home-custom-title"
        aria-describedby="home-custom-description"
        onClick={toggleMatch}
      >
        <img src="/mascot/peng-custom.png" width="62" height="62" loading="lazy" alt="" />
        <span>
          <span id="home-custom-title" className="home-banner-title">나에게 맞는 트렌드 찾기</span>
          <span id="home-custom-description" className="home-banner-description">활용 목적과 시간, 예산에 맞춰 골라 봐요.</span>
        </span>
      </button>
      <Link
        to="/lab?tab=join"
        className="home-banner home-banner-lab"
        aria-labelledby="home-lab-title"
        aria-describedby="home-lab-description"
      >
        <img src="/mascot/peng-lab.png" width="62" height="62" loading="lazy" alt="" />
        <div>
          <h2 id="home-lab-title" className="home-banner-title">검증 LAB · 모집 중</h2>
          <p id="home-lab-description" className="home-banner-description">출시 전에 소비자 반응을 먼저 확인해요.</p>
        </div>
      </Link>
    </div>
  )
}

export default function Home() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { search } = useLocation()
  const [votes, setVotes] = useState(readChoices)
  const [matchOpen, setMatchOpen] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const { snapshot, refreshing, failed, refresh } = useForecast()
  const selected = topics.find(({ id }) => id === searchParams.get('cat'))
  const category = selected?.id ?? 'all'
  const trends = snapshot?.trends ?? []
  const rankings = trends.filter(({ rank }) => rank !== null)
  const filtered = category === 'all' ? rankings : rankings.filter(({ topic }) => topic === category)
  const monitored = trends.filter(({ rank }) => rank === null)
  const recommendation = snapshot?.recommendation
  const pick = trends.find(({ id }) => id === recommendation?.id)
  const pollId = searchParams.get('poll')
  const prediction = pollId ? trends.find(({ id }) => id === pollId) : pick ?? rankings[0]
  const notice = !snapshot && refreshing
    ? '예보를 불러오고 있어요.'
    : !snapshot || snapshot.status === 'unavailable'
      ? '지금 예보를 불러오지 못했어요.'
      : '관측 근거를 기다리고 있어요.'

  function selectCategory(id: Category) {
    if (category === id) return
    const next = new URLSearchParams(searchParams)
    next.set('cat', id)
    setSearchParams(next, { preventScrollReset: true })
  }

  function recordVote(choice: PollChoice) {
    if (!prediction) return
    const next = { ...votes, ...readChoices(), [prediction.id]: choice }
    setVotes(next)
    try {
      localStorage.setItem(pollStorageKey, JSON.stringify(next))
    } catch {
      // The vote still works for the current page if storage is unavailable.
    }
  }

  return (
    <main id="main-content" className="site-shell home">
      <div className="home-intro">
        <p className="home-slogan">모두가 뛰어들기 전, 가장 먼저.</p>
        <h1 tabIndex={-1}>오늘의 유행 상륙 예보</h1>
        <p className="home-intro-description">해외에서 뜬 유행, 한국에 언제 올지 알려드려요.</p>
        {(snapshot?.stale || (failed && snapshot?.status === 'ready')) && (
          <p className="home-meta" role="status">최신 자료를 확인하지 못해 마지막 예보를 보여드려요.</p>
        )}
      </div>
      <CategoryRail selected={category} onSelect={selectCategory} />
      <div className="home-dashboard">
        <PickCard trend={pick} entry={recommendation?.kind === 'entry'} homeSearch={search} notice={notice} />
        <RankList
          trends={filtered}
          categoryLabel={category === 'all' ? undefined : selected?.label}
          homeSearch={search}
          notice={category !== 'all' && rankings.length ? '이 카테고리에서 확인된 순위가 없어요.' : notice}
          updatedAt={snapshot?.generatedAt}
          refreshing={refreshing}
          onRefresh={refresh}
        />
        <PredictionCard
          trend={prediction}
          notice={pollId && snapshot?.status === 'ready' ? '이 트렌드의 현재 예측을 확인할 수 없어요.' : notice}
          vote={prediction ? votes[prediction.id] : undefined}
          onVote={recordVote}
        />
      </div>
      <HomeBanners matchOpen={matchOpen} toggleMatch={() => setMatchOpen((open) => !open)} />
      <MatchPanel open={matchOpen} rankings={rankings} homeSearch={search} />
      <details className="home-sources" onToggle={(event) => setSourcesOpen(event.currentTarget.open)}>
        <summary>관측 자료와 출처 더 보기</summary>
        {sourcesOpen && (
          <div className="home-sources-content">
            <Link className="home-observed-link" to="/observed">
              <span>
                <strong>관찰 중인 트렌드</strong>
                <span>트렌드별 국내 검색 추이를 확인해요.</span>
              </span>
              <ChevronRight size={18} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            {monitored.length > 0 && (
              <section className="home-monitored" aria-labelledby="home-monitored-title">
                <h2 id="home-monitored-title">순위 미확인 트렌드</h2>
                <ul role="list">
                  {monitored.map(({ id, name }) => <li key={id}><Link to={`/trend/${id}`} state={{ homeSearch: search }}>{name}</Link></li>)}
                </ul>
              </section>
            )}
            <Suspense fallback={<p className="home-meta" role="status">관측 자료를 불러오고 있어요.</p>}>
              <div className="home-live-data">
                <GoogleTrendingNow />
                <LiveTrends />
              </div>
              <GoogleTrendObservations />
              <ResearchArchive />
            </Suspense>
          </div>
          )}
      </details>
    </main>
  )
}
