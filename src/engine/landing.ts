import { landingFactors } from './factors'
import { pastCases, sampleTrends } from './samples'
import type { Category, FactorKey, Poll, PollChoice, RankedTrend, RemainingOpportunity, Stage, Trend } from './types'

export { landingFactors } from './factors'

export function applyPollChoice(poll: Poll, choice?: PollChoice): Poll {
  return {
    up: poll.up + Number(choice === 'up'),
    down: poll.down + Number(choice === 'down'),
  }
}

export function pollResults(poll: Poll, choice?: PollChoice) {
  const { up, down } = applyPollChoice(poll, choice)
  const total = up + down
  const upPercent = total === 0 ? 0 : Math.round(up / total * 100)
  return { up, down, total, upPercent, downPercent: total === 0 ? 0 : 100 - upPercent }
}

export function calculateEarly(earlySignal: number, poll?: Poll) {
  const total = poll ? poll.up + poll.down : 0
  return poll && total >= 30 ? 0.5 * earlySignal + 0.5 * (poll.up / total * 100) : earlySignal
}

function landingScore(scores: Record<FactorKey, number>) {
  return Math.round(landingFactors.reduce((sum, { key, weight }) => sum + scores[key] * weight, 0) / 100)
}

export function calculateArrival(overseas: readonly number[], domestic: readonly number[]): { stage: Stage; ratio: number } {
  const overseasNow = overseas.at(-1) ?? 0
  const domesticNow = domestic.at(-1) ?? 0
  const ratio = overseasNow === 0 && domesticNow === 0 ? 0 : domesticNow / overseasNow
  const lastFour = domestic.slice(-4)
  const isDeclining = lastFour.length === 4 && lastFour.slice(1).every((value, index) => value < lastFour[index]!)

  if (isDeclining) return { stage: 'peak', ratio }
  if (ratio < 0.1) return { stage: 'before', ratio }
  if (ratio < 0.3) return { stage: 'soon', ratio }
  if (ratio < 0.6) return { stage: 'early', ratio }
  return { stage: 'spread', ratio }
}

export function calculateRemaining(stage: Stage, lagMonths: number, elapsedMonths: number): RemainingOpportunity {
  if (stage === 'spread' || stage === 'peak') return 'spread'
  const from = lagMonths - elapsedMonths
  return from > 0 ? { from, to: from + 1 } : 'soon-over'
}

export function rankTrends(trends: readonly Trend[] = sampleTrends, choice?: PollChoice): RankedTrend[] {
  const scored = trends.map((trend) => {
    const poll = trend.poll && applyPollChoice(trend.poll, choice)
    const early = calculateEarly(trend.factors.earlySignal, poll)
    const scores = { ...trend.factors, early }
    const { stage, ratio } = calculateArrival(trend.overseas, trend.domestic)

    return {
      ...trend,
      landing: landingScore(scores),
      early,
      stage,
      ratio,
      remain: calculateRemaining(stage, trend.lagMonths, trend.elapsedMonths),
      difficulty: Math.round((trend.difficultyBase * 5 + trend.triedDifficultyTotal) / (5 + trend.triedCount)),
      factorBreakdown: landingFactors.map((factor) => ({
        ...factor,
        score: Math.round(scores[factor.key]),
        note: trend.factorNotes[factor.key === 'early' ? 'earlySignal' : factor.key],
      })),
      pastCase: pastCases[trend.pastCaseId],
    }
  })

  scored.sort((a, b) => b.landing - a.landing || b.factors.momentum - a.factors.momentum || a.name.localeCompare(b.name, 'ko'))

  return scored.map((trend, index) => {
    const rank = index + 1
    return { ...trend, rank, delta: trend.yesterdayRank === null ? 'new' : trend.yesterdayRank - rank }
  })
}

export function filterTrends(ranked: readonly RankedTrend[], category: Category): RankedTrend[] {
  return ranked.filter(({ topic }) => category === 'all' || topic === category)
}

export function getBestEntry(ranked: readonly RankedTrend[]) {
  return ranked.find(({ stage }) => stage === 'soon' || stage === 'early')
}
