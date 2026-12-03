import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import currentArchive from '../public/data/archive-v1/current-trends.json' with { type: 'json' }
import sourceArchive from '../public/data/archive-v1/extension-sources.json' with { type: 'json' }
import { findTrackedTrend, trackedTrends } from './tracked-trend-catalog'

const currentRows = currentArchive.rows.map((row) => Object.fromEntries(currentArchive.columns.map((column, i) => [column, row[i]])))
const sourceRows = sourceArchive.rows.map((row) => Object.fromEntries(sourceArchive.columns.map((column, i) => [column, row[i]])))
const originalInputs = currentArchive.originalSha256 === '992edc4f5ca0852f0220348a9a19d1a84634800a2dcd919973eb65f447e3fb60'
  && sourceArchive.originalSha256 === '8d1c1fce08ffed962c2d34f201053557e5c86ba4601d1c38844420ab135d046f'

describe('tracked trend catalog', () => {
  it('projects all candidates in the input order without changing identity, fields or dates', () => {
    expect(trackedTrends.map(({ id }) => id)).toEqual(currentRows.map(({ trend_id }) => trend_id))
    expect(trackedTrends).toHaveLength(currentArchive.metadata.rowCount)
    expect(new Set(trackedTrends.map(({ id }) => id)).size).toBe(trackedTrends.length)

    for (const [index, row] of currentRows.entries()) {
      const candidate = trackedTrends[index]
      expect(candidate).toMatchObject({
        id: row.trend_id,
        nameKo: row.name_ko,
        nameEnLocal: row.name_en_local,
        category: row.category,
        observedMarket: row.observed_market,
        originRegion: row.origin_region ?? '',
        keywordKo: row.keyword_ko,
        keywordForeign: row.keyword_foreign,
        summary: row.summary_ko,
        evidenceFact: row.evidence_fact,
        signalKind: row.signal_kind,
        signalWindow: row.signal_window,
        metricName: row.metric_name,
        metricValue: row.metric_value === null ? '' : String(row.metric_value),
        metricUnit: row.metric_unit ?? '',
        sourceUrl: row.source_url,
        sourcePublicationDate: row.source_publication_date ?? '',
        observedAsOf: row.observed_as_of,
        uses: row.uses ?? undefined,
        applicationHypothesis: row.korea_application_hypothesis || undefined,
        riskHypothesis: row.risk_hypothesis || undefined,
      })
      expect(findTrackedTrend(candidate.id)).toBe(candidate)
    }
    expect(findTrackedTrend('unknown-archive-candidate')).toBeUndefined()
  })

  it('joins every linked source ID in order to its original candidate and evidence', () => {
    for (const [index, candidate] of trackedTrends.entries()) {
      const sourceIds = currentRows[index].source_ids
      if (sourceIds === null) {
        expect(candidate.sourceRecords).toBeUndefined()
        continue
      }
      expect(Array.isArray(sourceIds)).toBe(true)
      const records = (sourceIds as string[]).map((id) => {
        const source = sourceRows.find((row) => row.source_id === id)
        expect(source).toMatchObject({ entity_type: 'current', entity_id: candidate.id })
        return {
          publisher: source?.publisher,
          url: source?.url,
          publishedAt: source?.publication_date ?? '',
          observedAt: source?.retrieved_at,
          kind: source?.source_type,
          fact: source?.supported_fact,
        }
      })
      expect(candidate.sourceRecords).toEqual(records)
    }
  })

  it.runIf(originalInputs)('matches the former catalog exactly for the original source snapshots', () => {
    expect(trackedTrends).toHaveLength(32)
    expect(trackedTrends.reduce((sum, trend) => sum + (trend.sourceRecords?.length ?? 0), 0)).toBe(35)
    const fingerprint = createHash('sha256').update(JSON.stringify(trackedTrends)).digest('hex')
    expect(fingerprint).toBe('84e336c3a07b70a67428a8d4ca0ea6ea31e2d22b9c1f89984be809e4d999330a')
  })
})
