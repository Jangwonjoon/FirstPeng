import type { Topic } from './engine/types.js'

export interface TrendSource {
  title: string
  url: string
}

export const liveTrendMeasurementUnits = {
  posts_growth_lower_bound: 'percent',
  '30d_growth': 'percent',
  reported_yoy: 'percent',
  reported_sales_spike: 'percent',
  creators_this_week: 'creators',
  median_views_multiple: 'multiple',
} as const

export interface LiveTrendMeasurement {
  kind: keyof typeof liveTrendMeasurementUnits
  value: number
  unit: (typeof liveTrendMeasurementUnits)[keyof typeof liveTrendMeasurementUnits]
  sourceUrl: string
  observedAt: string
  publishedAt: string
  timeframe: string
  quote: string
}

export interface LiveTrendMetadata {
  topic?: Topic | null
  observedMarket?: string | null
  metric?: LiveTrendMeasurement | null
}

export interface DomesticSearchTrend {
  startDate: string
  endDate: string
  points: { week: string; index: number | null }[]
  fetchedAt?: string
  stale?: true
}

export interface LiveTrend extends LiveTrendMetadata {
  subject: string
  summary: string
  koreanKeyword: string
  sources: TrendSource[]
  domestic: DomesticSearchTrend | null
  domesticStale?: true
}

export type LiveTrendSnapshot = (
  | { status: 'unavailable' | 'empty'; generatedAt: string }
  | {
      status: 'ready'
      generatedAt: string
      origin: 'web-search' | 'attached-google-trends'
      domesticStatus: 'available' | 'no-data' | 'unavailable'
      trends: LiveTrend[]
    }
  ) & {
    discoveryStatus?: 'available' | 'no-data' | 'unavailable'
    stale?: true
  }
