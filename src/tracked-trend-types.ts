import type { DomesticSearchTrend } from './live-trend-types.js'

export type TrackedTrendSnapshot = {
  id: string
  generatedAt: string
  stale?: true
} & (
  | { status: 'available' | 'no-data'; domestic: DomesticSearchTrend }
  | { status: 'unavailable'; domestic: null }
)
