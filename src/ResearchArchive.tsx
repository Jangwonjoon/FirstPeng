import { ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import './research-archive.css'

const manifestUrl = '/data/archive-v1/manifest.json'
const archiveApi = '/api/archive'
const pageSize = 10

const groups = {
  research: '트렌드·출처 리서치',
  'trending-now': '국가별 24시간 검색어',
  explore: '기간별 검색 관측',
} as const

const labels: Record<string, string> = {
  name_ko: '이름', name_en_local: '영문·현지명', observed_market: '관측 시장',
  origin_region: '발생 지역', signal_status: '관측 상태', review_status: '검증 상태',
  korea_outcome_code: '국내 결과 코드', korea_evidence_status: '국내 근거 상태',
  korea_landing_score: '상륙 지수', korea_stage: '국내 도착 단계',
  observed_as_of: '관측 기준일', source_publication_date: '원문 발행일',
  publication_date: '발행일', retrieved_at: '수집일', source_url: '원문 링크',
  source_urls: '원문 링크', url: '원문 링크', request_url: '수집 요청 링크',
  source_id: '출처 ID', source_ids: '출처 ID', metric: '지표', metric_name: '지표',
  metric_unit: '단위', unit: '단위', value: '값', metric_value: '관측값',
  primary_value: '보고된 성과값', primary_unit: '성과 단위', unknowns: '미확인 항목',
  geo: '시장', period: '관측 시점', normalization: '정규화', provider: '공급자',
  status: '상태', validation_status: '검색어 검증 상태', keyword: '검색어',
  keyword_or_group: '검색어·그룹', evidence_fact: '관측 근거', paid_status: '유료 여부',
  supported_fact: '확인 근거', campaign_market: '캠페인 시장', start_date: '요청 시작일',
  end_date: '요청 종료일', language: '언어', geo_hint: '지역 힌트',
}

type ArchiveCell = string | number | boolean | string[] | null

interface DatasetSummary {
  id: string
  title: string
  category: keyof typeof groups
  fileName: string
  source: string
  sourceDate: string
  status: string
  note: string
  titleKey: string
  summaryKeys: string[]
  rowCount: number
  url: string
}

interface ArchiveManifest {
  version: number
  rowCount: number
  datasets: DatasetSummary[]
}

interface ArchiveDataset {
  metadata: DatasetSummary
  columns: string[]
  rows: ArchiveCell[][]
  references: Record<string, string>
}

type LoadResult<T> = { path: string } & ({ data: T } | { failed: true })

function useArchiveData<T>(path: string | undefined) {
  const [result, setResult] = useState<LoadResult<T>>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    fetch(path, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('자료를 불러오지 못했어요.')
        return response.json() as Promise<T>
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, failed: true })
      })
    return () => controller.abort()
  }, [path, attempt])

  function retry() {
    setResult(undefined)
    setAttempt((previous) => previous + 1)
  }

  return { result: result?.path === path ? result : undefined, retry }
}

function fieldLabel(column: string) {
  return labels[column] ?? column
}

function cellText(value: ArchiveCell | undefined): string {
  if (value === null || value === undefined) return ''
  return Array.isArray(value) ? value.join(' · ') : String(value)
}

function sourceHref(column: string, value: string) {
  const googleExplore = column === '탐색 링크' && value.startsWith('./explore?')
  if (!googleExplore && !/^(?:https?):\/\//i.test(value)) return undefined
  try {
    const url = new URL(value, googleExplore ? 'https://trends.google.com/trends/' : undefined)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url
  } catch {
    // Malformed source links remain visible as text.
  }
}

function referenceTo(reference: string, value: string) {
  if (reference === 'research-entity') {
    if (value.startsWith('cur-')) return { id: 'current-trends', column: 'trend_id' }
    if (value.startsWith('vir-')) return { id: 'viral-cases', column: 'viral_id' }
    return { id: 'historical-trends', column: 'trend_id' }
  }
  if (reference === 'source-index' || reference === 'extension-sources') return { id: reference, column: 'source_id' }
  return { id: reference, column: reference === 'trend-keywords' ? 'keyword_id' : 'trend_id' }
}

interface Selection {
  id: string
  query: string
  column?: string
}

function ArchiveValues({ column, value, reference, onSelect }: {
  column: string
  value: ArchiveCell
  reference: string | undefined
  onSelect: (selection: Selection) => void
}) {
  if (value === null) return <span className="archive-missing">기록 없음</span>
  const values = Array.isArray(value) ? value : [cellText(value)]
  return values.map((text, index) => {
    const href = sourceHref(column, text)
    if (href) return <a key={index} href={href.href} target="_blank" rel="noreferrer">{href.hostname}에서 보기</a>
    if (reference && text) {
      return <button type="button" key={index} onClick={() => onSelect({ ...referenceTo(reference, text), query: text })}>{text}</button>
    }
    return <span key={index}>{text}</span>
  })
}

function ArchiveRow({ dataset, row, onSelect }: {
  dataset: ArchiveDataset
  row: ArchiveCell[]
  onSelect: (selection: Selection) => void
}) {
  const { metadata, columns, references } = dataset
  const title = cellText(row[columns.indexOf(metadata.titleKey)]) || '제목 없는 기록'
  const summary = metadata.summaryKeys.map((column) => cellText(row[columns.indexOf(column)]))
    .filter(Boolean)
    .join(' · ')

  return (
    <li>
      <details className="archive-row">
        <summary>
          <span>
            <strong>{title}</strong>
            {summary && <span>{summary}</span>}
          </span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <dl>
          {columns.map((column, index) => (
            <div key={column}>
              <dt>{fieldLabel(column)}</dt>
              <dd><ArchiveValues column={column} value={row[index]} reference={references[column]} onSelect={onSelect} /></dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  )
}

function LoadFailure({ retry }: { retry: () => void }) {
  return (
    <div className="archive-load-failure" role="status">
      <p>자료를 불러오지 못했어요.</p>
      <button type="button" onClick={retry}>다시 불러오기</button>
    </div>
  )
}

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase()
}

function ArchiveRecords({ dataset, selection, onSelect }: {
  dataset: ArchiveDataset
  selection: Selection
  onSelect: (selection: Selection) => void
}) {
  const [page, setPage] = useState(1)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const rows = useMemo(() => dataset.rows.map((values, index) => ({
    values,
    index,
    queryText: normalized(values.map(cellText).join(' ')),
  })), [dataset])
  const query = normalized(selection.query).trim()
  const queryWords = query ? query.split(/\s+/u) : []
  const columnIndex = selection.column ? dataset.columns.indexOf(selection.column) : -1
  const matching = rows.filter(({ values, queryText }) => columnIndex >= 0
    ? normalized(cellText(values[columnIndex])) === query
    : queryWords.every((word) => queryText.includes(word)))
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize))
  const pageRows = matching.slice((page - 1) * pageSize, page * pageSize)

  function selectPage(number: number) {
    setPage(number)
    resultHeading.current?.focus()
  }

  return (
    <div className="archive-records">
      <h3 ref={resultHeading} tabIndex={-1} aria-live="polite">{matching.length.toLocaleString('ko-KR')}개 기록</h3>
      {pageRows.length > 0 ? (
        <ul>
          {pageRows.map(({ values, index }) => <ArchiveRow key={index} dataset={dataset} row={values} onSelect={onSelect} />)}
        </ul>
      ) : <p>검색어에 맞는 기록이 없어요.</p>}
      {pageCount > 1 && (
        <div className="archive-pages" aria-label="기록 페이지">
          <button type="button" disabled={page === 1} onClick={() => selectPage(page - 1)}>이전</button>
          <span aria-live="polite">{page} / {pageCount}</span>
          <button type="button" disabled={page === pageCount} onClick={() => selectPage(page + 1)}>다음</button>
        </div>
      )}
    </div>
  )
}

function ArchiveBrowser() {
  const manifestRequest = useArchiveData<ArchiveManifest>(archiveApi)
  const manifest = manifestRequest.result && 'data' in manifestRequest.result ? manifestRequest.result.data : undefined
  const [chosen, setChosen] = useState<Selection>({ id: '', query: '' })
  const searchField = useRef<HTMLInputElement>(null)
  const selected = manifest?.datasets.find(({ id }) => id === chosen.id) ?? manifest?.datasets[0]
  const datasetRequest = useArchiveData<ArchiveDataset>(selected && `${archiveApi}/${encodeURIComponent(selected.id)}`)
  const request = datasetRequest.result

  function openReference(selection: Selection) {
    setChosen(selection)
    searchField.current?.focus()
  }

  if (!manifest) {
    return manifestRequest.result
      ? <LoadFailure retry={manifestRequest.retry} />
      : <p className="archive-progress" role="status">자료 목록을 불러오고 있어요.</p>
  }

  return (
    <div className="archive-browser">
      <p className="archive-overview">
        {manifest.datasets.length}개 자료 · {manifest.rowCount.toLocaleString('ko-KR')}개 기록
        <a href={manifestUrl} target="_blank" rel="noreferrer">자료 목록 JSON</a>
      </p>
      <div className="archive-fields">
        <label>
          <span>자료 선택</span>
          <select value={selected?.id ?? ''} onChange={(event) => setChosen({ id: event.target.value, query: '' })}>
            {Object.entries(groups).map(([group, name]) => (
              <optgroup key={group} label={name}>
                {manifest.datasets.filter(({ category }) => category === group).map(({ id, title, rowCount }) => (
                  <option key={id} value={id}>{title} ({rowCount})</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          <span>이 자료에서 검색</span>
          <input
            ref={searchField}
            type="search"
            value={chosen.query}
            onChange={(event) => setChosen({ id: selected?.id ?? '', query: event.target.value })}
          />
        </label>
      </div>
      {selected && (
        <div className="archive-metadata">
          <strong>{selected.title}</strong>
          <p>{selected.source} · {selected.sourceDate} · {selected.status}</p>
          <p>{selected.note}</p>
          <a href={selected.url} target="_blank" rel="noreferrer">선택한 자료 JSON</a>
        </div>
      )}
      {request && 'data' in request ? (
        <ArchiveRecords key={JSON.stringify([selected?.id, chosen.query, chosen.column])} dataset={request.data} selection={chosen} onSelect={openReference} />
      ) : request ? <LoadFailure retry={datasetRequest.retry} /> : <p className="archive-progress" role="status">기록을 불러오고 있어요.</p>}
    </div>
  )
}

export default function ResearchArchive() {
  const [open, setOpen] = useState(false)
  return (
    <section className="research-archive" aria-labelledby="archive-heading">
      <h2 id="archive-heading">
        <button type="button" className="archive-trigger" aria-expanded={open} aria-controls="research-archive-content" onClick={() => setOpen(!open)}>
          전체 데이터
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </h2>
      <div id="research-archive-content" hidden={!open}>{open && <ArchiveBrowser />}</div>
    </section>
  )
}
