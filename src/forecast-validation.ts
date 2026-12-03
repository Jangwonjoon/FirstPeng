import type { ForecastSnapshot, ForecastTrend } from './forecast-types'

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const nullableNumber = (value: unknown) => value === null || (typeof value === 'number' && Number.isFinite(value))

function sourceUrl(value: unknown) {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch { return false }
}

function evidence(value: unknown) {
  return record(value) && sourceUrl(value.url) && typeof value.title === 'string' && typeof value.note === 'string'
}

export function isForecastTrend(value: unknown): value is ForecastTrend {
  if (!record(value) || typeof value.id !== 'string' || typeof value.name !== 'string' || typeof value.summary !== 'string') return false
  if (!nullableNumber(value.rank) || !nullableNumber(value.landing) || typeof value.coverage !== 'number') return false
  if (!Array.isArray(value.factors) || !value.factors.every(f => record(f) && typeof f.key === 'string' && nullableNumber(f.score) && Array.isArray(f.evidence) && f.evidence.every(evidence))) return false
  if (!Array.isArray(value.evidence) || !value.evidence.every(evidence)) return false
  if (value.history !== null && (!record(value.history) || !sourceUrl(value.history.url))) return false
  return Array.isArray(value.overseas) && value.overseas.every(item => record(item) && sourceUrl(item.sourceUrl)) && (value.uses === null || Array.isArray(value.uses))
    && (value.domestic === null || (record(value.domestic) && Array.isArray(value.domestic.points)
      && value.domestic.points.every(p => record(p) && date(p.week) && nullableNumber(p.index))))
}

export function parseForecast(value: unknown): ForecastSnapshot | undefined {
  if (!record(value) || !date(value.generatedAt) || !['ready','empty','unavailable'].includes(String(value.status))) return
  if (!Array.isArray(value.trends) || !value.trends.every(isForecastTrend)) return
  if (value.recommendation !== null && (!record(value.recommendation) || typeof value.recommendation.id !== 'string'
    || !['entry','observation'].includes(String(value.recommendation.kind)))) return
  return value as unknown as ForecastSnapshot
}
