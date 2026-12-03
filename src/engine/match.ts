import type { Cost, Time, Use } from './types'

export type MatchBudget = Exclude<Cost, 3>

export interface MatchConditions {
  use?: Use
  time?: Time
  budget?: MatchBudget
}

export interface MatchableForecast {
  id: string
  name: string
  rank: number | null
  uses: readonly Use[] | null
  time: Time | null
  cost: Cost | null
}

export function matchRankedTrends<Forecast extends MatchableForecast>(rankings: readonly Forecast[], { use, time, budget }: MatchConditions) {
  const matches: Forecast[] = []
  let rankedCount = 0
  let unverifiedCount = 0

  for (const trend of rankings) {
    if (trend.rank == null) continue
    rankedCount++

    const useMismatch = use !== undefined && trend.uses != null && !trend.uses.includes(use)
    const timeMismatch = time !== undefined && trend.time != null && trend.time > time
    const budgetMismatch = budget !== undefined && trend.cost != null && trend.cost > budget
    if (useMismatch || timeMismatch || budgetMismatch) continue

    const useUnverified = use !== undefined && trend.uses == null
    const timeUnverified = time !== undefined && trend.time == null
    const budgetUnverified = budget !== undefined && trend.cost == null
    if (useUnverified || timeUnverified || budgetUnverified) {
      unverifiedCount++
    } else {
      matches.push(trend)
    }
  }

  return { matches, rankedCount, unverifiedCount }
}
