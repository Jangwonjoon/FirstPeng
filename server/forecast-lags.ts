import currentArchive from '../public/data/archive-v1/current-trends.json' with { type: 'json' }
import historicalArchive from '../public/data/archive-v1/historical-trends.json' with { type: 'json' }
import sourceArchive from '../public/data/archive-v1/source-index.json' with { type: 'json' }
import type { ForecastLagEvidence } from '../src/forecast-types.js'

interface ArchiveTable {
  columns: readonly string[]
  rows: readonly (readonly unknown[])[]
}

export interface ForecastLagArchive {
  current: ArchiveTable
  historical: ArchiveTable
  sources: ArchiveTable
}

const attachedLagArchive: ForecastLagArchive = { current: currentArchive, historical: historicalArchive, sources: sourceArchive }

function records({ columns, rows }: ArchiveTable) {
  return rows.map((row): Record<string, unknown> => Object.fromEntries(columns.map((column, index) => [column, row[index]])))
}

function parseArchivedDate(date: unknown, precision: unknown) {
  if (typeof date !== 'string') return null
  const match = /^(\d{4})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.exec(date)
  if (!match || precision !== (match[3] ? 'DAY' : 'MONTH')) return null
  if (match[3]) {
    const timestamp = new Date(`${date}T00:00:00.000Z`)
    if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== date) return null
  }
  return { date, month: Number(match[1]) * 12 + Number(match[2]), hasDay: Boolean(match[3]) }
}

type CalendarDate = NonNullable<ReturnType<typeof parseArchivedDate>>

function isAfter(left: CalendarDate, right: CalendarDate) {
  return left.month > right.month || (left.hasDay && right.hasDay && left.date > right.date)
}

function isWebSource(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false
  try {
    const source = new URL(value)
    return (source.protocol === 'https:' || source.protocol === 'http:') && !source.username && !source.password
  } catch {
    return false
  }
}

export function getForecastLagEvidence(now: Date, archive = attachedLagArchive): Record<string, ForecastLagEvidence> {
  if (!Number.isFinite(now.getTime())) return {}
  // Use the current calendar date in Korea for elapsed month buckets.
  const today = parseArchivedDate(new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10), 'DAY')
  if (!today) return {}
  const historicalById = new Map(records(archive.historical).map((row) => [row.trend_id, row]))
  const sourcesById = new Map(records(archive.sources).map((row) => [row.source_id, row]))
  const evidence: [string, ForecastLagEvidence][] = []

  for (const candidate of records(archive.current)) {
    const id = candidate.trend_id
    const historyId = candidate.related_historical_id
    if (typeof id !== 'string' || !id || typeof historyId !== 'string' || !historyId) continue
    const caseRow = historicalById.get(historyId)
    if (!caseRow || typeof caseRow.name_ko !== 'string' || caseRow.evidence_tier !== 'BOTH'
      || caseRow.lag_method !== 'month_bucket_difference' || !Array.isArray(caseRow.source_ids)) continue

    const historicalSource = caseRow.source_ids.map((sourceId) => sourcesById.get(sourceId)).find((source) => (
      source?.trend_id === historyId && source.evidence_role === 'MULTI_SCOPE' && isWebSource(source.url)
    ))
    const historicalUrl = historicalSource?.url
    const candidateUrl = candidate.foreign_surge_source_url ?? candidate.source_url
    if (!historicalSource || !isWebSource(historicalUrl) || !isWebSource(candidateUrl)) continue

    // The current archive has no explicitly dated surge fields. A report date or observation period cannot fill them.
    const candidateSurge = parseArchivedDate(candidate.foreign_surge_date, candidate.foreign_surge_precision)
    const overseas = parseArchivedDate(caseRow.foreign_surge_date, caseRow.foreign_surge_precision)
    const korea = parseArchivedDate(caseRow.korea_surge_date, caseRow.korea_surge_precision)
    const archivedAt = parseArchivedDate(caseRow.observed_as_of, 'DAY')
    if (!candidateSurge || !overseas || !korea || !archivedAt) continue
    if (isAfter(overseas, korea) || isAfter(korea, archivedAt) || isAfter(archivedAt, today) || isAfter(candidateSurge, today)) continue

    const lagMonths = korea.month - overseas.month
    if (lagMonths !== caseRow.lag_months) continue
    const fact = typeof historicalSource.supported_fact === 'string' ? historicalSource.supported_fact : ''
    evidence.push([id, {
      name: caseRow.name_ko,
      url: historicalUrl,
      observedAt: archivedAt.date,
      overseasSurgeAt: overseas.date,
      koreaSurgeAt: korea.date,
      candidateOverseasSurgeAt: candidateSurge.date,
      lagMonths,
      elapsedMonths: today.month - candidateSurge.month,
      notes: [fact, '보관 자료에 기록된 급상승 날짜의 달 차이로 계산했어요.'].filter(Boolean).join(' · '),
    }])
  }

  return Object.fromEntries(evidence)
}
