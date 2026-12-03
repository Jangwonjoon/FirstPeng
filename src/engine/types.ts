export type Topic = 'food' | 'fashion' | 'life' | 'it' | 'meme' | 'mkt'
export type Category = 'all' | Topic
export type Use = 'app' | 'menu' | 'sourcing' | 'shortform' | 'marketing' | 'popup'
export type Time = 0 | 1 | 2 | 3
export type Cost = 0 | 1 | 2 | 3
export type Stage = 'before' | 'soon' | 'early' | 'spread' | 'peak'
export type PollChoice = 'up' | 'down'
export type Poll = Record<PollChoice, number>

export interface Factors {
  momentum: number
  fit: number
  similarity: number
  earlySignal: number
  viral: number
  localize: number
}

export type FactorKey = Exclude<keyof Factors, 'earlySignal'> | 'early'

export interface FactorBreakdown {
  key: FactorKey
  label: string
  weight: number
  score: number
  note: string
}

export interface PastCase {
  id: string
  name: string
  steps: readonly { when: string; label: string; desc: string }[]
  lagMonths: number
  result: 'spread' | 'faded' | 'failed'
}

export interface Trend {
  id: string
  name: string
  summary: string
  origin: string
  topic: Topic
  uses: readonly Use[]
  factors: Factors
  factorNotes: Record<keyof Factors, string>
  yesterdayRank: number | null
  overseas: readonly number[]
  domestic: readonly number[]
  pastCaseId: string
  lagMonths: number
  elapsedMonths: number
  difficultyBase: number
  triedCount: number
  triedDifficultyTotal: number
  time: Time
  cost: Cost
  people: string
  needs: string
  risks: readonly [string, string]
  poll?: Poll
}

export type RemainingOpportunity = { from: number; to: number } | 'soon-over' | 'spread'

export interface RankedTrend extends Trend {
  landing: number
  rank: number
  delta: number | 'new'
  stage: Stage
  ratio: number
  remain: RemainingOpportunity
  difficulty: number
  early: number
  factorBreakdown: FactorBreakdown[]
  pastCase: PastCase
}
