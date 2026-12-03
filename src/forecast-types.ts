import type { Cost, FactorKey, Stage, Time, Topic, Use } from './engine/types.js'
import type { GoogleFeedItem, GoogleMarketCode } from './google-feed-types.js'
import type { DomesticSearchTrend } from './live-trend-types.js'

export interface ForecastEvidence {
  kind: 'research' | 'google' | 'openai' | 'naver' | 'history'
  title: string
  url: string
  observedAt: string | null
  publishedAt: string | null
  metricLabel?: string
  metricValue?: string
  metricUnit?: string
  note: string
}

export interface ForecastFactor {
  key: FactorKey
  label: string
  weight: number
  score: number | null
  points: number | null
  method: string
  proxy: boolean
  evidence: ForecastEvidence[]
}

export interface ForecastGoogleMatch extends GoogleFeedItem {
  geo: GoogleMarketCode
  fetchedAt: string
}

export interface ForecastLagEvidence {
  name: string
  url: string
  observedAt: string
  overseasSurgeAt: string
  koreaSurgeAt: string
  candidateOverseasSurgeAt: string
  lagMonths: number
  elapsedMonths: number
  notes: string
}

export interface ForecastTrend {
  id: string
  name: string
  summary: string
  koreanKeyword?: string
  topic: Topic | null
  origin: string | null
  observedMarket: string | null
  landing: number | null
  coverage: number
  rank: number | null
  delta: number | 'new' | null
  stage: Stage | null
  stageReason: string
  remain: { from: number; to: number } | null
  factors: ForecastFactor[]
  evidence: ForecastEvidence[]
  domestic: DomesticSearchTrend | null
  overseas: ForecastGoogleMatch[]
  history: ForecastLagEvidence | null
  uses: readonly Use[] | null
  time: Time | null
  cost: Cost | null
  applicationHypothesis: string | null
  riskHypothesis: string | null
}

interface ForecastRecommendation {
  id: string
  kind: 'entry' | 'observation'
}

export interface ForecastSnapshot {
  generatedAt: string
  status: 'ready' | 'empty' | 'unavailable'
  trends: ForecastTrend[]
  recommendation: ForecastRecommendation | null
  stale?: true
}
