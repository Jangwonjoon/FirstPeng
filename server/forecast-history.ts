import { getSharedValue, setSharedValue } from './forecast-cache.js'
import type { ForecastSnapshot, ForecastTrend } from '../src/forecast-types.js'

const day = 24 * 60 * 60
const seoulOffset = 9 * 60 * 60 * 1000
type RankMap = Record<string, number>
export interface StoredForecastRecord { generatedAt: string; trend: ForecastTrend }

function dateKey(date: Date) {
  return new Date(date.getTime() + seoulOffset).toISOString().slice(0, 10)
}

export async function getPreviousForecastRanks(now: Date): Promise<RankMap | undefined> {
  const yesterday = new Date(now.getTime() - day * 1000)
  return getSharedValue<RankMap>('ranks:' + dateKey(yesterday))
}

export async function rememberForecast(snapshot: ForecastSnapshot) {
  const { generatedAt, trends } = snapshot
  if (snapshot.stale || snapshot.status !== 'ready') return
  const ranks: RankMap = Object.fromEntries(trends.filter(t => t.rank !== null).map(t => [t.id, t.rank!]))
  const writes: Promise<void>[] = []
  if (Object.keys(ranks).length) writes.push(setSharedValue('ranks:' + dateKey(new Date(generatedAt)), ranks, 3 * day))
  // Curated candidate IDs are always included in the forecast. Discovery IDs can rotate out.
  for (const trend of trends) {
    if (!trend.id.startsWith('cur-')) writes.push(setSharedValue('record:' + trend.id, { generatedAt, trend }, 7 * day))
  }
  await Promise.all(writes)
}

export function getStoredForecastRecord(id: string) {
  return getSharedValue<StoredForecastRecord>('record:' + id)
}
