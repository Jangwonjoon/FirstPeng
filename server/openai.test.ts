import { describe, expect, it, vi } from 'vitest'
import { discoverLiveTrends } from './openai'

const pressUrl = 'https://publisher.example/news/sample-trend'
const industryUrl = 'https://industry.example/research/sample-trend'
const candidate = {
  subject: '모의 트렌드',
  summary: '해외에서 나타난 소비 동향을 소개해요.',
  koreanKeyword: '모의 트렌드',
  sourceUrls: [pressUrl, industryUrl],
}

function search(sources: string[]) {
  return {
    type: 'web_search_call',
    status: 'completed',
    action: { type: 'search', sources: sources.map((url) => ({ type: 'url', url })) },
  }
}

function answer(candidates: unknown[], annotations: unknown[] = []) {
  return {
    type: 'message',
    status: 'completed',
    role: 'assistant',
    content: [{ type: 'output_text', text: JSON.stringify({ candidates }), annotations }],
  }
}

function responseWith(output: unknown[]) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'completed', output }))
}

describe('OpenAI 실데이터 후보 검색', () => {
  it('검색 응답에서 확인된 실제 URL만 후보의 근거로 노출해요', async () => {
    const fetcher = responseWith([
      search([industryUrl]),
      answer([
        { ...candidate, sourceUrls: [`${pressUrl}?utm_source=example`, industryUrl, 'https://fake.example/article'] },
      ], [
        { type: 'url_citation', url: pressUrl, title: '해외 보도 자료' },
      ]),
    ])

    await expect(discoverLiveTrends({
      apiKey: 'mock-key', fetcher, now: new Date('2026-11-26T18:00:00Z'),
    })).resolves.toEqual([{
      subject: candidate.subject,
      summary: candidate.summary,
      koreanKeyword: candidate.koreanKeyword,
      topic: null,
      observedMarket: null,
      metric: null,
      sources: [
        { title: '해외 보도 자료', url: pressUrl },
        { title: 'industry.example', url: industryUrl },
      ],
    }])

    const [url, request] = fetcher.mock.calls[0]!
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(JSON.parse(String(request?.body))).toMatchObject({
      input: expect.stringContaining('2026-11-27'),
      tools: [{ type: 'web_search' }],
      include: ['web_search_call.action.sources'],
      store: false,
      text: { format: {
        strict: true,
        schema: { properties: { candidates: { items: {
          required: expect.arrayContaining(['topic', 'topicSourceUrl', 'observedMarket', 'observedMarketSourceUrl', 'metric']),
          properties: {
            topic: { type: ['string', 'null'], enum: ['food', 'fashion', 'life', 'it', 'meme', 'mkt', null] },
            metric: { anyOf: expect.arrayContaining([{ type: 'null' }, expect.objectContaining({ type: 'object', additionalProperties: false })]) },
          },
        } } } },
      } },
    })
  })

  it('같은 후보에 연결된 출처가 뒷받침하는 분류와 해외 시장만 유지해요', async () => {
    const fetcher = responseWith([
      search([pressUrl, industryUrl]),
      answer([
        { ...candidate, topic: 'food', topicSourceUrl: `${pressUrl}#article`, observedMarket: 'us-ca', observedMarketSourceUrl: pressUrl },
        { ...candidate, koreanKeyword: '지원하지 않는 후보', topic: 'all', topicSourceUrl: pressUrl, observedMarket: 'US-ZZ', observedMarketSourceUrl: pressUrl },
        {
          ...candidate, koreanKeyword: '후보 출처와 다른 링크', sourceUrls: [pressUrl],
          topic: 'it', topicSourceUrl: industryUrl, observedMarket: 'JP', observedMarketSourceUrl: industryUrl,
        },
      ]),
    ])
    const results = await discoverLiveTrends({ apiKey: 'mock-key', fetcher })
    expect(results.map(({ topic, observedMarket }) => [topic, observedMarket])).toEqual([
      ['food', 'US-CA'], [null, null], [null, null],
    ])
  })

  const metricCandidate = {
    ...candidate,
    topic: 'food', topicSourceUrl: pressUrl, observedMarket: 'US', observedMarketSourceUrl: pressUrl,
  }
  const measurement = {
    kind: 'reported_sales_spike', value: 40, unit: 'percent', sourceUrl: `${pressUrl}?utm_source=example`,
    observedAt: '2026-11-20', publishedAt: '2026-11-22', timeframe: 'over the last two weeks',
    quote: 'U.S. sales rose 40% compared with the prior period.',
  }
  const now = new Date('2026-11-26T18:00:00Z')

  it('같은 출처·시장과 연결된 최근 측정 한 건만 보존해요', async () => {
    const fetcher = responseWith([
      search([industryUrl]),
      answer([{ ...metricCandidate, metric: measurement }], [
        { type: 'url_citation', url: pressUrl, title: '판매 관측 보도' },
      ]),
    ])
    const [trend] = await discoverLiveTrends({ apiKey: 'mock-key', fetcher, now })
    expect(trend.metric).toEqual({ ...measurement, sourceUrl: pressUrl })
  })

  it.each([
    ['다른 링크', { sourceUrl: industryUrl }],
    ['알려지지 않은 지표', { kind: 'trend_score' }],
    ['다른 단위', { unit: 'multiple' }],
    ['인용과 다른 값', { value: 41 }],
    ['음수', { value: -40 }],
    ['단위가 다른 인용', { quote: 'U.S. sales rose on day 40.' }],
    ['인용 속에 다른 백분율', { quote: 'A 40% discount pushed sales up.' }],
    ['정확한 값처럼 표기한 하한', { quote: 'U.S. sales rose by more than 40%.' }],
    ['중복된 값', { quote: 'U.S. sales rose 40%, compared with prior growth of 30%.' }],
    ['범위', { quote: 'U.S. sales rose 30–40%.' }],
    ['전망', { quote: 'U.S. sales are expected to rise 40%.' }],
    ['근거 없는 기간', { timeframe: 'recently' }],
    ['60일을 지난 관측', { observedAt: '2026-09-01' }],
    ['미래 기사', { publishedAt: '2026-11-28' }],
    ['기사 이후 관측', { observedAt: '2026-11-23' }],
    ['존재하지 않는 날짜', { observedAt: '2026-11-31' }],
  ])('%s인 정량 근거는 보류해요', async (_name, invalid) => {
    const fetcher = responseWith([search([pressUrl, industryUrl]), answer([
      { ...metricCandidate, metric: { ...measurement, ...invalid } },
    ])])
    const [trend] = await discoverLiveTrends({ apiKey: 'mock-key', fetcher, now })
    expect(trend.metric).toBeNull()
    expect(trend.topic).toBe('food')
  })

  it('근거가 없거나 올바른 한국어 검색어가 없는 후보를 버려요', async () => {
    const fetcher = responseWith([
      search([industryUrl]),
      answer([
        { ...candidate, sourceUrls: ['https://fake.example/article'] },
        { ...candidate, koreanKeyword: 'English only' },
        { ...candidate, subject: ' ', sourceUrls: [industryUrl] },
      ]),
    ])
    await expect(discoverLiveTrends({ apiKey: 'mock-key', fetcher })).resolves.toEqual([])
  })

  it('완료된 검색이 없으면 후보를 내보내지 않아요', async () => {
    const fetcher = responseWith([answer([candidate], [{ type: 'url_citation', url: pressUrl, title: '모의 기사' }])])
    await expect(discoverLiveTrends({ apiKey: 'mock-key', fetcher })).resolves.toEqual([])
  })

  it('중복 키워드를 제외하고 최대 3개 후보를 골라요', async () => {
    const fetcher = responseWith([
      search([industryUrl]),
      answer([
        candidate,
        { ...candidate, koreanKeyword: '  모의   트렌드 ' },
        { ...candidate, koreanKeyword: '두 번째 후보' },
        { ...candidate, koreanKeyword: '세 번째 후보' },
        { ...candidate, koreanKeyword: '네 번째 후보' },
      ]),
    ])
    const result = await discoverLiveTrends({ apiKey: 'mock-key', fetcher })
    expect(result.map(({ koreanKeyword }) => koreanKeyword)).toEqual(['모의 트렌드', '두 번째 후보', '세 번째 후보'])
  })

  it('공급자 오류 본문은 전달하지 않아요', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('provider details', { status: 429 }))
    await expect(discoverLiveTrends({ apiKey: 'mock-key', fetcher })).rejects.toThrow('OpenAI request failed (429).')
  })

  it.each([
    [401, 'invalid_api_key', 'invalid_api_key'],
    [429, 'insufficient_quota', 'insufficient_quota'],
    [401, 'unexpected provider value', undefined],
  ])('알려진 공급자 오류 코드만 남겨요', async (status, code, expectedCode) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      error: { code, message: 'Sensitive provider error details' },
    }, { status }))

    await expect(discoverLiveTrends({ apiKey: 'mock-key', fetcher })).rejects.toMatchObject({
      status, code: expectedCode, message: `OpenAI request failed (${status}).`,
    })
  })
})
