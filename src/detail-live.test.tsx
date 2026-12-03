// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Detail from './Detail'
import type { ForecastEvidence, ForecastTrend } from './forecast-types'

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }))
vi.mock('./ForecastProvider', () => ({ useForecastRecord: lookup }))

const evidence: ForecastEvidence = {
  kind: 'research',
  title: '원문 자료',
  url: 'https://example.com/trend',
  observedAt: '2026-11-26',
  publishedAt: '2026-11',
  metricLabel: '해시태그 증가율',
  metricValue: '40',
  metricUnit: '%',
  note: '출처가 보고한 게시물 증가율이에요.',
}

const trend: ForecastTrend = {
  id: 'cur-no-bake-dessert',
  name: '노베이크 디저트',
  summary: '오븐 없이 만드는 디저트예요.',
  topic: 'food',
  origin: null,
  observedMarket: 'US',
  landing: null,
  coverage: 0,
  rank: null,
  delta: null,
  stage: null,
  stageReason: '서로 비교할 수 있는 관심도 자료가 없어요.',
  remain: null,
  factors: [{
    key: 'momentum',
    label: '해외 성장 모멘텀',
    weight: 25,
    score: null,
    points: null,
    method: '비교 가능한 연속 관측값이 더 필요해요.',
    proxy: false,
    evidence: [evidence],
  }],
  evidence: [evidence],
  domestic: {
    startDate: '2026-11-09',
    endDate: '2026-11-22',
    points: [{ week: '2026-11-09', index: null }, { week: '2026-11-16', index: 72 }],
  },
  overseas: [],
  history: null,
  uses: ['menu'],
  time: null,
  cost: null,
  applicationHypothesis: '한입 디저트 형태를 검토해요.',
  riskHypothesis: '계절에 따라 수요가 달라질 수 있어요.',
}

function record(value: ForecastTrend | undefined, options: { archived?: boolean; loading?: boolean; failed?: boolean } = {}) {
  return { trend: value, archived: false, loading: false, failed: false, refresh: vi.fn(), ...options }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  lookup.mockReset().mockReturnValue(record(undefined))
  localStorage.clear()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

function mount(id: string) {
  act(() => root.render(
    <MemoryRouter initialEntries={[{ pathname: `/trend/${id}`, state: { homeSearch: '?cat=food' } }]}>
      <Routes><Route path="/trend/:id" element={<Detail />} /></Routes>
    </MemoryRouter>,
  ))
}

describe('관측으로 만든 트렌드 상세', () => {
  it('실측 출처와 별도 차트를 렌더링하고 확인되지 않은 단계와 기회를 미산정으로 보여줘요', () => {
    lookup.mockReturnValue(record(trend))
    mount(trend.id)

    expect(container.querySelector('h1')?.textContent).toBe(trend.name)
    const referenceImage = container.querySelector('.detail-hero-art img')
    expect(referenceImage?.getAttribute('src')).toBe('/trends/mini-dessert.webp')
    expect(referenceImage?.getAttribute('alt')).toBe('푸드 카테고리 참고 이미지')
    expect(container.querySelector('.detail-hero-art figcaption')?.textContent).toBe('카테고리 참고 이미지')
    const forecast = container.querySelector('[aria-label="상륙 예보"]')
    expect(forecast?.textContent).toContain('도착 단계 미산정')
    expect(forecast?.textContent).toContain('근거 확보 가중치 0%')
    expect(forecast?.querySelector('[aria-current="step"]')).toBeNull()
    expect(forecast?.textContent).not.toMatch(/45%|2~3개월/)
    expect(container.querySelector('#detail-factors')?.textContent).toBe('상륙 지수의 근거')
    expect(container.querySelector('.detail-factor-unknown')?.textContent).toBe('미산정')
    expect(container.querySelector('.detail-factor-track')).toBeNull()
    expect(container.querySelectorAll('.detail-observation-series svg[role="img"]')).toHaveLength(2)
    expect(container.querySelector('svg[aria-label^="네이버 주간 검색 관심도"]')?.getAttribute('aria-label'))
      .toMatch(/값 없음.*72/)
    expect(container.querySelector('a[href="https://example.com/trend"]')?.textContent).toBe('원문 자료')
    expect(container.textContent).toContain('관측 날짜가 확인되면 사례별 확산 시차를 표시해요.')
    expect(container.textContent).toContain('활용 가설')
    expect(container.textContent).toContain('검토할 가설')
    expect(container.querySelector('.detail-predict')?.getAttribute('href')).toBe('/?cat=food&poll=cur-no-bake-dessert#prediction')
    expect(container.querySelector('.detail-lab-entry')?.getAttribute('href')).toBe('/lab')
    act(() => container.querySelector<HTMLButtonElement>('.detail-save')?.click())
    expect(JSON.parse(localStorage.getItem('firstpeng.saved.v1') ?? '[]')).toEqual([trend.id])
  })

  it('실제로 산정된 0점과 가중치 및 확인된 과거 관측 날짜를 살려요', () => {
    lookup.mockReturnValue(record({
      ...trend, topic: null, landing: 0, coverage: 25, rank: 4, delta: 2, stage: 'soon', remain: { from: 2, to: 3 },
      factors: [{ ...trend.factors[0], score: 0, points: 0, proxy: true }],
      history: {
        name: '과거 출처 사례', url: evidence.url, observedAt: '2026-11-26',
        overseasSurgeAt: '2024-01', koreaSurgeAt: '2024-07', candidateOverseasSurgeAt: '2026-07-01',
        lagMonths: 6, elapsedMonths: 4, notes: '두 관측일의 월 차이를 사용했어요.',
      },
    }))
    mount(trend.id)

    expect(container.querySelector('.detail-hero-art-placeholder')).not.toBeNull()
    expect(container.querySelector('.detail-hero-art img')).toBeNull()
    expect(container.querySelector('#detail-factors')?.textContent).toBe('왜 0점인가요')
    expect(container.querySelector('.detail-factor-score')?.textContent).toBe('0')
    expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('도착 직전')
    expect(container.querySelector('.detail-case-card time')?.getAttribute('datetime')).toBe('2024-01')
    expect(container.querySelector('.detail-case-card')?.textContent).toContain('확인된 확산 시차 6개월')
    expect(container.querySelector('.detail-forecast-opportunity')?.textContent).toBe('2~3개월')
  })

  it('실패한 직접 접근과 보관된 이전 데모를 구분해요', () => {
    const failed = record(undefined, { failed: true })
    lookup.mockReturnValue(failed)
    mount('missing-live-id')

    expect(container.querySelector('h1')?.textContent).toBe('트렌드 정보를 불러오지 못했어요')
    act(() => container.querySelector<HTMLButtonElement>('.detail-retry')?.click())
    expect(failed.refresh).toHaveBeenCalledOnce()
    expect(container.querySelector('.detail-forecast')).toBeNull()

    act(() => root.unmount())
    root = createRoot(container)
    mount('mini-dessert')
    expect(container.querySelector('h1')?.textContent).toBe('미니어처 디저트')
    expect(container.querySelector('.detail-example')?.textContent).toBe('보관된 예시 예보')
    expect(container.querySelector('.detail-predict')?.getAttribute('href')).toBe('/?cat=food#prediction')
  })
})
