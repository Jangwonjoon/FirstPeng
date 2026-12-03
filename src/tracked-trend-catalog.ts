import currentArchive from '../public/data/archive-v1/current-trends.json' with { type: 'json' }
import sourceArchive from '../public/data/archive-v1/extension-sources.json' with { type: 'json' }
import { useLabels } from './engine/labels.js'
import type { Use } from './engine/types.js'

// Observation records from the attached current_trends.csv snapshot.
// Source facts and metrics retain their original scopes and precision.
export interface TrackedTrendSource {
  readonly publisher: string
  readonly url: string
  readonly publishedAt: string
  readonly observedAt: string
  readonly kind: string
  readonly fact: string
}

export interface TrackedTrend {
  readonly id: string
  readonly nameKo: string
  readonly nameEnLocal: string
  readonly category: string
  readonly observedMarket: string
  readonly originRegion: string
  readonly keywordKo: string
  readonly keywordForeign: string
  readonly summary: string
  readonly evidenceFact: string
  readonly signalKind: string
  readonly signalWindow: string
  readonly metricName: string
  readonly metricValue: string
  readonly metricUnit: string
  readonly sourceUrl: string
  readonly sourcePublicationDate: string
  readonly observedAsOf: string
  readonly uses?: readonly Use[]
  readonly applicationHypothesis?: string
  readonly riskHypothesis?: string
  readonly sourceRecords?: readonly TrackedTrendSource[]
}

interface ArchiveTable {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly unknown[])[]
}

interface ArchiveRow {
  readonly location: string
  readonly fields: Readonly<Record<string, unknown>>
}

function rowsOf({ columns, rows }: ArchiveTable, fileName: string): ArchiveRow[] {
  if (new Set(columns).size !== columns.length) throw new Error(`Duplicate archive columns in ${fileName}`)
  return rows.map((values, index) => {
    const location = `${fileName} row ${index + 1}`
    if (values.length !== columns.length) throw new Error(`Unexpected column count in ${location}`)
    return { location, fields: Object.fromEntries(columns.map((column, i) => [column, values[i]])) }
  })
}

function text(row: ArchiveRow, column: string): string {
  const value = row.fields[column]
  if (typeof value !== 'string') throw new TypeError(`Expected text for ${column} in ${row.location}`)
  return value
}

function nullableText(row: ArchiveRow, column: string): string {
  return row.fields[column] === null ? '' : text(row, column)
}

function strings(row: ArchiveRow, column: string): string[] {
  const value = row.fields[column]
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new TypeError(`Expected a text list for ${column} in ${row.location}`)
  }
  return value
}

function metricValue(row: ArchiveRow): string {
  const value = row.fields.metric_value
  if (value === null) return ''
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`Expected a numeric metric in ${row.location}`)
  }
  return String(value)
}

function isUse(value: string): value is Use {
  return Object.hasOwn(useLabels, value)
}

function usesOf(row: ArchiveRow): readonly Use[] | undefined {
  if (row.fields.uses === null) return undefined
  const uses = strings(row, 'uses')
  if (!uses.every(isUse)) throw new TypeError(`Unknown use in ${row.location}`)
  return uses
}

function indexById(rows: ArchiveRow[], column: string) {
  const index = new Map<string, ArchiveRow>()
  for (const row of rows) {
    const id = text(row, column)
    if (!id || index.has(id)) throw new Error(`Missing or duplicate ${column} in ${row.location}`)
    index.set(id, row)
  }
  return index
}

function sourceRecordsOf(
  row: ArchiveRow,
  trendId: string,
  sources: ReadonlyMap<string, ArchiveRow>,
): readonly TrackedTrendSource[] | undefined {
  if (row.fields.source_ids === null) return undefined

  return strings(row, 'source_ids').map((sourceId) => {
    const source = sources.get(sourceId)
    if (!source || text(source, 'entity_type') !== 'current' || text(source, 'entity_id') !== trendId) {
      throw new Error(`Invalid archive source link ${sourceId} for ${trendId}`)
    }
    return {
      publisher: text(source, 'publisher'),
      url: text(source, 'url'),
      publishedAt: nullableText(source, 'publication_date'),
      observedAt: text(source, 'retrieved_at'),
      kind: text(source, 'source_type'),
      fact: text(source, 'supported_fact'),
    }
  })
}

function buildCatalog(trends: ArchiveTable, sources: ArchiveTable): readonly TrackedTrend[] {
  const trendRows = indexById(rowsOf(trends, 'current-trends.json'), 'trend_id')
  const sourceRows = indexById(rowsOf(sources, 'extension-sources.json'), 'source_id')

  return Array.from(trendRows, ([id, row]) => ({
    id,
    nameKo: text(row, 'name_ko'),
    nameEnLocal: text(row, 'name_en_local'),
    category: text(row, 'category'),
    observedMarket: text(row, 'observed_market'),
    originRegion: nullableText(row, 'origin_region'),
    keywordKo: text(row, 'keyword_ko'),
    keywordForeign: text(row, 'keyword_foreign'),
    summary: text(row, 'summary_ko'),
    evidenceFact: text(row, 'evidence_fact'),
    signalKind: text(row, 'signal_kind'),
    signalWindow: text(row, 'signal_window'),
    metricName: text(row, 'metric_name'),
    metricValue: metricValue(row),
    metricUnit: nullableText(row, 'metric_unit'),
    sourceUrl: text(row, 'source_url'),
    sourcePublicationDate: nullableText(row, 'source_publication_date'),
    observedAsOf: text(row, 'observed_as_of'),
    uses: usesOf(row),
    applicationHypothesis: nullableText(row, 'korea_application_hypothesis') || undefined,
    riskHypothesis: nullableText(row, 'risk_hypothesis') || undefined,
    sourceRecords: sourceRecordsOf(row, id, sourceRows),
  }))
}

export const trackedTrends = buildCatalog(currentArchive, sourceArchive)

export function findTrackedTrend(id: string): TrackedTrend | undefined {
  return trackedTrends.find((trend) => trend.id === id)
}
