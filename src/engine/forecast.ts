import type { ForecastEvidence, ForecastFactor, ForecastGoogleMatch, ForecastLagEvidence, ForecastSnapshot, ForecastTrend } from '../forecast-types.js'
import { googleMarkets, type GoogleTrendsFeed } from '../google-feed-types.js'
import { liveTrendMeasurementUnits, type DomesticSearchTrend, type LiveTrend, type LiveTrendMeasurement, type LiveTrendSnapshot } from '../live-trend-types.js'
import type { TrackedTrend } from '../tracked-trend-catalog.js'
import { landingFactors } from './factors.js'
import type { FactorKey, Stage, Topic } from './types.js'

const day = 86_400_000
const week = 7 * day
const kstOffset = 9 * 3_600_000
const naverUrl = 'https://datalab.naver.com/keyword/trendSearch.naver'
const categories: readonly Topic[] = ['food', 'fashion', 'life', 'it', 'meme', 'mkt']

export interface ForecastInput {
  now: Date
  tracked: readonly TrackedTrend[]
  discovery?: LiveTrendSnapshot | null
  google?: GoogleTrendsFeed | null
  domesticById?: Readonly<Record<string, DomesticSearchTrend | null>>
  previousRanks?: Readonly<Record<string, number>>
  historyById?: Readonly<Record<string, ForecastLagEvidence>>
}

interface Candidate {
  id: string
  name: string
  summary: string
  koreanKeyword: string
  lookup: Set<string>
  research?: TrackedTrend
  discovery?: LiveTrend
}

interface FactorSignal {
  score: number
  method: string
  evidence: ForecastEvidence[]
}

interface ObservedMeasure {
  kind: string
  unit: string
  value: number
}

const measurementLabels: Record<LiveTrendMeasurement['kind'], string> = {
  posts_growth_lower_bound: '해시태그 게시물 증가율 하한',
  '30d_growth': '단일 영상의 30일 조회 증가율',
  reported_yoy: '전년 대비 검색 증가율',
  reported_sales_spike: '판매 증가율',
  creators_this_week: '주간 참여 제작자 수',
  median_views_multiple: '기준 대비 조회수 중앙값 비율',
}

const measurementUnitLabels = { percent: '%', creators: '명', multiple: '배' } as const

const missingMethods: Record<FactorKey, string> = {
  momentum: '해외 성장이나 최근 출처를 점수로 반영할 관측 자료가 부족해요.',
  fit: '국내 소비자 적합성을 판단할 검증 자료가 없어요.',
  similarity: '같은 기준으로 비교할 과거 확산 자료가 없어요.',
  early: '같은 검색어의 최근 네 주를 비교할 자료가 없어요.',
  viral: '여러 제작자의 참여나 콘텐츠 확산을 판단할 관측 자료가 없어요.',
  localize: '국내 유통, 가격, 제작 조건을 판단할 검증 자료가 없어요.',
}

function normalizeTerm(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
}

export function discoveredForecastId(koreanKeyword: string) {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(normalizeTerm(koreanKeyword))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }
  return `web-${hash.toString(16).padStart(16, '0')}`
}

function webUrl(input: string) {
  try {
    const url = new URL(input)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url
  } catch {
    // Missing or malformed source URLs do not support a score.
  }
  return null
}

function recent(date: string, now: Date, maxAge: number, futureTolerance = 0) {
  const timestamp = Date.parse(date)
  return Number.isFinite(timestamp) && timestamp <= now.getTime() + futureTolerance && timestamp >= now.getTime() - maxAge
}

function topicOf(value: string | undefined) {
  return categories.find((category) => category === value) ?? null
}

function candidatesFrom(tracked: readonly TrackedTrend[], discovery: LiveTrendSnapshot | null | undefined) {
  const candidates = tracked.map((research): Candidate => ({
    id: research.id,
    name: research.nameKo,
    summary: research.summary,
    koreanKeyword: research.keywordKo,
    lookup: new Set([research.keywordKo, research.keywordForeign, research.nameKo, research.nameEnLocal].map(normalizeTerm).filter(Boolean)),
    research,
  }))
  const byTerm = new Map<string, Candidate>()
  for (const candidate of candidates) {
    for (const term of candidate.lookup) if (!byTerm.has(term)) byTerm.set(term, candidate)
  }

  if (discovery?.status !== 'ready' || discovery.origin !== 'web-search') return candidates
  for (const discovered of discovery.trends) {
    const term = normalizeTerm(discovered.koreanKeyword)
    const name = normalizeTerm(discovered.subject)
    if (!term || !name || !discovered.sources.some(({ url }) => webUrl(url))) continue
    const existing = byTerm.get(term) ?? byTerm.get(name)
    if (existing) {
      existing.discovery ??= discovered
      existing.lookup.add(term)
      existing.lookup.add(name)
      byTerm.set(term, existing)
      byTerm.set(name, existing)
    } else {
      const candidate = {
        id: discoveredForecastId(term),
        name: discovered.koreanKeyword.trim(),
        summary: discovered.summary,
        koreanKeyword: discovered.koreanKeyword,
        lookup: new Set([term, name]),
        discovery: discovered,
      }
      candidates.push(candidate)
      byTerm.set(term, candidate)
      byTerm.set(name, candidate)
    }
  }
  return candidates
}

function researchEvidence(research: TrackedTrend | undefined): ForecastEvidence[] {
  if (!research) return []
  const summaryUrl = webUrl(research.sourceUrl)
  const publisher = research.sourceRecords?.find(({ url }) => url === research.sourceUrl)?.publisher
  const primary: ForecastEvidence[] = summaryUrl ? [{
    kind: 'research',
    title: publisher || summaryUrl.hostname,
    url: research.sourceUrl,
    observedAt: research.observedAsOf || null,
    publishedAt: research.sourcePublicationDate || null,
    metricLabel: research.metricName || undefined,
    metricValue: research.metricValue || undefined,
    metricUnit: research.metricUnit || undefined,
    note: research.signalWindow ? `${research.evidenceFact} · 관측 기간 ${research.signalWindow}` : research.evidenceFact,
  }] : []
  return [...primary, ...(research.sourceRecords ?? []).flatMap((source): ForecastEvidence[] => {
    const url = webUrl(source.url)
    if (!url || url.href === summaryUrl?.href) return []
    return [{
      kind: 'research',
      title: source.publisher || url.hostname,
      url: source.url,
      observedAt: source.observedAt || null,
      publishedAt: source.publishedAt || null,
      note: source.fact || source.kind,
    }]
  })]
}

function discoveryEvidence(candidate: Candidate, collectedAt: string | undefined): ForecastEvidence[] {
  const discovery = candidate.discovery
  return discovery?.sources.flatMap(({ title, url }): ForecastEvidence[] => webUrl(url) ? [{
    kind: 'openai', title, url, observedAt: collectedAt ?? null, publishedAt: null, note: discovery.summary,
  }] : []) ?? []
}

function googleMatches(candidate: Candidate, google: GoogleTrendsFeed | null | undefined): ForecastGoogleMatch[] {
  return google?.markets.flatMap(({ geo, status, items }) => status === 'ready'
    ? items.filter(({ title, sourceUrl }) => candidate.lookup.has(normalizeTerm(title)) && webUrl(sourceUrl))
      .map((item) => ({ ...item, geo, fetchedAt: google.fetchedAt }))
    : []) ?? []
}

function googleEvidence(match: ForecastGoogleMatch): ForecastEvidence {
  const market = googleMarkets.find(({ geo }) => geo === match.geo)?.label ?? match.geo
  return {
    kind: 'google',
    title: `Google Trending Now · ${market} · ${match.title}`,
    url: match.sourceUrl,
    publishedAt: match.publishedAt,
    observedAt: match.fetchedAt,
    metricLabel: match.searchVolume ? '급상승 목록 검색량 구간' : undefined,
    metricValue: match.searchVolume ?? undefined,
    note: '급상승 목록의 검색어와 후보 검색어가 일치해요.',
  }
}

function isObservedIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

function domesticEvidence(series: DomesticSearchTrend | null, keyword: string): ForecastEvidence[] {
  if (!series) return []
  const point = [...series.points].filter(({ index }) => isObservedIndex(index)).sort((a, b) => a.week.localeCompare(b.week)).at(-1)
  return [{
    kind: 'naver',
    title: `네이버 데이터랩 · ${keyword}`,
    url: naverUrl,
    observedAt: series.fetchedAt ?? point?.week ?? series.endDate,
    publishedAt: null,
    metricLabel: point ? '마지막 관측 주의 상대 검색 관심도' : undefined,
    metricValue: point ? String(point.index) : undefined,
    metricUnit: point ? '0–100 상대 지수' : undefined,
    note: `${series.startDate} ~ ${series.endDate} · 검색어 내부 주간 상대 검색 관심도${series.stale ? ' · 이전 조회' : ''}`,
  }]
}

function latestCompletedMonday(now: Date) {
  const korea = new Date(now.getTime() + kstOffset)
  const dayOffset = (korea.getUTCDay() + 6) % 7
  return korea.setUTCHours(0, 0, 0, 0) - (dayOffset + 7) * day
}

function recentValues(series: DomesticSearchTrend | null, now: Date): number[] {
  if (!series || series.stale) return []
  const lastMonday = latestCompletedMonday(now)
  const lastSunday = new Date(lastMonday + 6 * day).toISOString().slice(0, 10)
  if (series.endDate !== lastSunday) return []

  const values: number[] = []
  for (const offset of [3, 2, 1, 0]) {
    const date = new Date(lastMonday - offset * week).toISOString().slice(0, 10)
    const points = series.points.filter(({ week: at }) => at === date)
    if (points.length !== 1 || !isObservedIndex(points[0].index)) return []
    values.push(points[0].index)
  }
  return values
}

function domesticSignal(series: DomesticSearchTrend | null, now: Date, evidence: ForecastEvidence[]) {
  const values = recentValues(series, now)
  if (values.length !== 4) return {
    stage: null,
    stageReason: '국내 검색 관심도에서 연속된 최근 네 주를 확인하면 잠정 단계를 판단할 수 있어요.',
    signal: null,
  }

  const [first, second, third, fourth] = values
  const change = (third + fourth - first - second) / 2
  const stage: Stage | null = first > second && second > third && third > fourth
    ? 'peak'
    : change >= 10 && fourth > third ? 'early' : null
  const stageReason = stage === 'peak'
    ? '같은 검색어의 지수가 최근 네 주에 세 번 연속 내려가 잠정 하락 신호로 표시해요.'
    : stage === 'early'
      ? '최근 두 주의 평균이 앞선 두 주보다 10점 이상 높고 마지막 주에도 상승해 잠정 초기 관심 신호로 표시해요.'
      : '최근 네 주에 연속 하락이나 잠정 초기 관심의 기준을 충족하는 움직임이 없어요.'

  return {
    stage,
    stageReason,
    signal: {
      score: cap(change * 2, 100),
      method: '같은 검색어의 최근 2주 평균과 앞선 2주 평균 차이 1점당 2점을 반영해요. 상승이 없으면 0점이고 최대 100점이에요.',
      evidence,
    },
  }
}

function cap(value: number, maximum: number) {
  return Math.min(maximum, Math.max(0, value))
}

function researchMeasure(tracked: TrackedTrend): ObservedMeasure | null {
  if (!tracked.metricValue.trim()) return null
  const value = Number(tracked.metricValue)
  return Number.isFinite(value) ? { kind: tracked.metricName, unit: tracked.metricUnit, value } : null
}

function measureMomentum({ kind, unit, value }: ObservedMeasure, evidence: ForecastEvidence[]): FactorSignal | null {
  if (unit !== 'percent') return null
  switch (kind) {
    case 'posts_growth_lower_bound':
      return { score: cap(value * 0.75, 75), evidence, method: '해시태그 게시물의 보도된 증가 하한 1%당 0.75점을 반영해요. 상한은 75점이에요.' }
    case '30d_growth':
      return { score: cap(40 * Math.log1p(Math.max(0, value) / 100) / Math.log(6), 40), evidence, method: '한 영상의 30일 조회 증가율을 로그 척도로 환산해요. 500%에서 40점 상한에 도달해요.' }
    case 'reported_yoy':
      return { score: cap(value * 0.175, 70), evidence, method: '보도된 전년 대비 검색 증가율 1%당 0.175점을 반영해요. 상한은 70점이에요.' }
    case 'reported_sales_spike':
      return { score: cap(value * 1.2, 60), evidence, method: '보도된 판매 증가율 1%당 1.2점을 반영해요. 상한은 60점이에요.' }
    default:
      return null
  }
}

function measureViral({ kind, unit, value }: ObservedMeasure, evidence: ForecastEvidence[]): FactorSignal | null {
  if (kind === 'creators_this_week' && unit === 'creators') {
    return { score: cap(value * 1.3, 65), evidence, method: '보고된 주간 참여 제작자 1명당 1.3점을 반영해요. 상한은 65점이에요.' }
  }
  if (kind === 'median_views_multiple' && unit === 'multiple') {
    return { score: cap((value - 1) * 75 / 19, 75), evidence, method: '보고된 조회수 중앙값 비율이 1배면 0점, 20배 이상이면 75점이에요. 사이 값은 같은 간격으로 환산해요.' }
  }
  return null
}

function observedNewsMeasure(metric: LiveTrendMeasurement | null | undefined, sources: ForecastEvidence[], now: Date) {
  if (!metric || !Object.hasOwn(liveTrendMeasurementUnits, metric.kind)
    || liveTrendMeasurementUnits[metric.kind] !== metric.unit || !Number.isFinite(metric.value)
    || metric.observedAt.length !== 10 || monthIndex(metric.observedAt) === null
    || metric.publishedAt.length !== 10 || monthIndex(metric.publishedAt) === null
    || metric.observedAt > metric.publishedAt || !metric.timeframe.trim() || !metric.quote.trim()
    || !recent(metric.observedAt, now, 60 * day, kstOffset) || !recent(metric.publishedAt, now, 60 * day, kstOffset)) return null
  if (metric.unit === 'creators' && (!Number.isInteger(metric.value) || metric.value < 0)) return null
  if (metric.unit === 'multiple' && metric.value < 0) return null
  const href = webUrl(metric.sourceUrl)?.href
  const source = href && sources.find(({ url }) => webUrl(url)?.href === href)
  if (!source) return null

  const evidence: ForecastEvidence = {
    ...source,
    title: `보도에서 자동 추출 · ${source.title}`,
    observedAt: metric.observedAt,
    publishedAt: metric.publishedAt,
    metricLabel: measurementLabels[metric.kind],
    metricValue: String(metric.value),
    metricUnit: measurementUnitLabels[metric.unit],
    note: `${metric.timeframe} · “${metric.quote}”`,
  }
  return { metric, evidence }
}

function withAutomaticExtraction(signal: FactorSignal | null): FactorSignal | null {
  return signal && {
    ...signal,
    score: signal.score * 0.9,
    method: `${signal.method} 보도에서 자동 추출한 값은 같은 척도의 90%를 반영해요.`,
  }
}

function stronger(a: FactorSignal | null, b: FactorSignal | null) {
  if (a && b) return a.score >= b.score ? a : b
  return a ?? b
}

function strongestMomentum(research: FactorSignal | null, overseas: ForecastGoogleMatch[], googleFresh: boolean, discovery: ForecastEvidence[], discoveryFresh: boolean): FactorSignal | null {
  const markets = new Set(overseas.map(({ geo }) => geo)).size
  const feed = googleFresh && markets > 0 ? {
    score: cap(45 + (markets - 1) * 5, 80),
    evidence: overseas.map(googleEvidence),
    method: '해외 Google 급상승 목록의 일치 검색어를 첫 지역 45점, 추가 지역마다 5점으로 반영해요. 상한은 80점이에요.',
  } : null
  if (research && feed) return research.score >= feed.score ? research : feed
  if (research || feed) return research ?? feed

  if (!discoveryFresh || !discovery.length) return null
  const domains = new Set(discovery.map(({ url }) => webUrl(url)?.hostname.replace(/^www\./, ''))).size
  return {
    score: cap(20 + (domains - 1) * 5, 30),
    evidence: discovery,
    method: '최근 수집에서 해외 보도 출처를 확보하면 첫 출처 도메인 20점, 추가 도메인마다 5점을 반영해요. 상한은 30점이에요.',
  }
}

function monthIndex(value: string) {
  const date = /^(\d{4})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.exec(value)
  if (!date) return null
  if (date[3]) {
    const timestamp = Date.parse(`${value}T00:00:00Z`)
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return null
  }
  return Number(date[1]) * 12 + Number(date[2])
}

function validHistory(history: ForecastLagEvidence | undefined, now: Date) {
  if (!history || !webUrl(history.url) || !recent(history.observedAt, now, Number.POSITIVE_INFINITY, day)) return null
  const overseas = monthIndex(history.overseasSurgeAt)
  const korea = monthIndex(history.koreaSurgeAt)
  const candidate = monthIndex(history.candidateOverseasSurgeAt)
  const current = monthIndex(new Date(now.getTime() + kstOffset).toISOString().slice(0, 7))
  if (overseas === null || korea === null || candidate === null || current === null || korea > current) return null
  if (korea < overseas || current < candidate || korea - overseas !== history.lagMonths || current - candidate !== history.elapsedMonths) return null
  return history
}

function roundPoints(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function buildTrend(candidate: Candidate, input: ForecastInput, domestic: DomesticSearchTrend | null): ForecastTrend {
  const research = candidate.research
  const researchSources = researchEvidence(research)
  const discoverySources = discoveryEvidence(candidate, input.discovery?.generatedAt)
  const matches = googleMatches(candidate, input.google)
  const overseas = matches.filter(({ geo }) => geo !== 'KR')
  const naverSources = domesticEvidence(domestic, candidate.koreanKeyword)
  const domesticEvaluation = domesticSignal(domestic, input.now, naverSources)

  const discoveryFresh = Boolean(input.discovery && !input.discovery.stale && recent(input.discovery.generatedAt, input.now, day))
  const measure = observedNewsMeasure(candidate.discovery?.metric, discoverySources, input.now)
  const usableResearch = research && researchSources.length > 0 && webUrl(research.sourceUrl)
    && recent(research.observedAsOf, input.now, 60 * day, day)
    && recent(research.sourcePublicationDate || research.observedAsOf, input.now, 60 * day, day) ? research : null
  const archivedMeasure = usableResearch ? researchMeasure(usableResearch) : null
  const momentumArchive = archivedMeasure ? measureMomentum(archivedMeasure, researchSources.slice(0, 1)) : null
  const viralArchive = archivedMeasure ? measureViral(archivedMeasure, researchSources.slice(0, 1)) : null
  const momentumNews = discoveryFresh && measure ? withAutomaticExtraction(measureMomentum(measure.metric, [measure.evidence])) : null
  const viralNews = discoveryFresh && measure ? withAutomaticExtraction(measureViral(measure.metric, [measure.evidence])) : null
  const viral = stronger(viralArchive, viralNews)
  const viralSources = new Set(viral?.evidence.map(({ url }) => url))
  const momentum = strongestMomentum(
    stronger(momentumArchive, momentumNews), overseas,
    Boolean(input.google && !input.google.stale && recent(input.google.fetchedAt, input.now, day)),
    discoverySources.filter(({ url }) => !viralSources.has(url)),
    discoveryFresh,
  )

  const signals: Partial<Record<FactorKey, FactorSignal | null>> = { momentum, early: domesticEvaluation.signal, viral }
  const factors = landingFactors.map((definition): ForecastFactor => {
    const signal = signals[definition.key]
    return {
      ...definition,
      score: signal ? roundPoints(signal.score) : null,
      points: signal ? roundPoints(signal.score * definition.weight / 100) : null,
      method: signal?.method ?? missingMethods[definition.key],
      proxy: Boolean(signal),
      evidence: signal?.evidence ?? [],
    }
  })
  const coverage = factors.reduce((sum, { score, weight }) => score === null ? sum : sum + weight, 0)
  const landing = coverage ? Math.round(landingFactors.reduce((sum, { key, weight }) => {
    const signal = signals[key]
    return signal ? sum + signal.score * weight / 100 : sum
  }, 0)) : null

  const history = validHistory(input.historyById?.[candidate.id], input.now)
  const remainingMonths = history ? history.lagMonths - history.elapsedMonths : 0
  const historySource: ForecastEvidence[] = history ? [{
    kind: 'history', title: history.name, url: history.url, observedAt: history.observedAt, publishedAt: null, note: history.notes,
  }] : []
  const researchMarket = research?.observedMarket || null
  const discoveredMarket = candidate.discovery?.observedMarket ?? null

  return {
    id: candidate.id,
    name: candidate.name,
    summary: candidate.summary,
    koreanKeyword: candidate.koreanKeyword,
    topic: topicOf(research?.category) ?? candidate.discovery?.topic ?? null,
    origin: research?.originRegion || null,
    observedMarket: researchMarket && researchMarket !== 'UNSPECIFIED_FOREIGN' ? researchMarket : discoveredMarket ?? researchMarket,
    landing,
    coverage,
    rank: null,
    delta: null,
    stage: domesticEvaluation.stage,
    stageReason: domesticEvaluation.stageReason,
    remain: remainingMonths > 0 && domesticEvaluation.stage !== 'peak' ? { from: remainingMonths, to: remainingMonths + 1 } : null,
    factors,
    evidence: [...researchSources, ...(measure ? [measure.evidence] : []), ...discoverySources, ...matches.map(googleEvidence), ...naverSources, ...historySource],
    domestic,
    overseas,
    history,
    uses: research?.uses?.length ? research.uses : null,
    time: null,
    cost: null,
    applicationHypothesis: research?.applicationHypothesis || null,
    riskHypothesis: research?.riskHypothesis || null,
  }
}

function snapshotDomestic(discovery: LiveTrendSnapshot | null | undefined) {
  const series = new Map<string, DomesticSearchTrend>()
  if (discovery?.status !== 'ready') return series
  for (const trend of discovery.trends) {
    if (!trend.domestic) continue
    const domestic: DomesticSearchTrend = { ...trend.domestic, fetchedAt: trend.domestic.fetchedAt ?? discovery.generatedAt }
    if (discovery.stale || trend.domesticStale) domestic.stale = true
    series.set(normalizeTerm(trend.koreanKeyword), domestic)
  }
  return series
}

export function buildForecast(input: ForecastInput): ForecastSnapshot {
  const discoveryDomestic = snapshotDomestic(input.discovery)
  const trends = candidatesFrom(input.tracked, input.discovery).map((candidate) => buildTrend(
    candidate,
    input,
    input.domesticById?.[candidate.id] ?? discoveryDomestic.get(normalizeTerm(candidate.koreanKeyword)) ?? null,
  ))

  trends.sort((a, b) => (
    (b.landing ?? -1) - (a.landing ?? -1)
    || (b.factors[0].score ?? -1) - (a.factors[0].score ?? -1)
    || a.name.localeCompare(b.name, 'ko')
    || a.id.localeCompare(b.id)
  ))
  const previous = input.previousRanks
    ? new Map(Object.entries(input.previousRanks).filter(([, rank]) => Number.isInteger(rank) && rank > 0))
    : null
  trends.forEach((trend, position) => {
    if (trend.landing === null) return
    trend.rank = position + 1
    const oldRank = previous?.get(trend.id)
    trend.delta = oldRank !== undefined ? oldRank - trend.rank : previous?.size ? 'new' : null
  })

  const entry = trends.find(({ rank, stage }) => rank !== null && (stage === 'early' || stage === 'soon'))
  const observed = trends.find(({ evidence }) => evidence.length > 0)
  const recommendation = entry ? { id: entry.id, kind: 'entry' as const }
    : observed ? { id: observed.id, kind: 'observation' as const } : null
  return {
    generatedAt: input.now.toISOString(),
    status: trends.length ? 'ready' : input.discovery?.status === 'unavailable' ? 'unavailable' : 'empty',
    trends,
    recommendation,
  }
}
