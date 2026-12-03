// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Home from './Home'
import type { ForecastSnapshot, ForecastTrend } from './forecast-types'

const store = vi.hoisted(() => ({ current: undefined as ForecastSnapshot | undefined }))
vi.mock('./ForecastProvider', () => ({
  useForecast: () => ({ snapshot: store.current, refreshing: false, failed: false, refresh: async () => {} }),
}))

const firstTrend: ForecastTrend = {
  id: 'current-food',
  name: '새 푸드 트렌드',
  summary: '',
  topic: 'food',
  origin: null,
  observedMarket: 'US',
  landing: 20,
  coverage: 25,
  rank: 4,
  delta: null,
  stage: 'early',
  stageReason: '국내 관측값',
  remain: null,
  factors: [],
  evidence: [],
  domestic: null,
  overseas: [],
  history: null,
  uses: null,
  time: null,
  cost: null,
  applicationHypothesis: null,
  riskHypothesis: null,
}
const otherTrend: ForecastTrend = {
  ...firstTrend,
  id: 'current-fashion',
  name: '새 패션 트렌드',
  topic: 'fashion',
  rank: 5,
}
const unrankedTrend: ForecastTrend = {
  ...firstTrend,
  id: 'under-observation',
  name: '관찰 중인 항목',
  rank: null,
  landing: null,
  stage: null,
}

let container: HTMLDivElement
let root: Root

function mount(search: string) {
  act(() => root.render(
    <MemoryRouter initialEntries={[`/${search}`]}>
      <Home />
    </MemoryRouter>,
  ))
}

function button(label: string, scope: ParentNode) {
  return Array.from(scope.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === label)!
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  store.current = {
    status: 'ready',
    generatedAt: '2026-11-27T08:00:00.000Z',
    trends: [firstTrend, otherTrend, unrankedTrend],
    recommendation: { id: firstTrend.id, kind: 'entry' },
  }
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it('원래 카드 순서를 유지하고 분류를 바꿔도 종합 순위를 유지해요', () => {
  mount('?cat=food')
  const primary = container.querySelector('.home')!
  const rail = primary.querySelector('.home-topics')!
  const recommendation = primary.querySelector('.home-pick')!
  const ranking = primary.querySelector('.home-ranking')!
  const supplemental = primary.querySelector('.home-sources')!

  expect(rail.compareDocumentPosition(recommendation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(recommendation.textContent).toContain('지금 들어가기 좋은 1위')
  expect(recommendation.textContent).toContain('관측 시장 미국')
  expect(recommendation.textContent).toContain('반영 가중치 25%')
  expect(ranking.querySelectorAll('.home-rank-row')).toHaveLength(1)
  expect(ranking.querySelector('li')?.value).toBe(4)
  expect(ranking.textContent).toContain('남은 기회 미확인')
  expect(supplemental.querySelector('.home-live-data')).toBeNull()
  expect(ranking.textContent).not.toContain(unrankedTrend.name)

  act(() => button('패션·뷰티', rail).click())
  expect(ranking.querySelectorAll('.home-rank-row')).toHaveLength(1)
  expect(ranking.querySelector('li')?.value).toBe(5)
})

it('점수와 순위가 없는 추천에는 순위를 붙이지 않아요', () => {
  store.current = {
    ...store.current!,
    trends: [{ ...unrankedTrend, observedMarket: 'GLOBAL_PLATFORM' }],
    recommendation: { id: unrankedTrend.id, kind: 'observation' },
  }
  mount('')
  const recommendation = container.querySelector('.home-pick')!
  expect(recommendation.querySelector('h2')?.textContent).toBe('지금 주목할 트렌드')
  expect(recommendation.textContent).toContain('관측 시장 글로벌 플랫폼')
  expect(recommendation.textContent).toContain('종합 순위 미확인')
})

it('선택한 트렌드의 내 투표만 표시하고 기존 저장값을 유지해요', () => {
  localStorage.setItem('firstpeng.poll.v1', JSON.stringify({ 'mini-dessert': 'down', 'current-food': 'up' }))
  mount('?poll=current-fashion#prediction')
  const poll = container.querySelector('#prediction')!
  expect(poll.textContent).toContain('새 패션 트렌드, 한국에서도 뜰까요?')
  expect(poll.textContent).not.toContain('내 선택 ·')
  act(() => button('안 뜬다', poll).click())
  expect(poll.textContent).toContain('내 선택 · 안 뜬다')
  expect(poll.textContent).not.toContain('%')
  expect(document.activeElement).toBe(button('다시 고르기', poll))
  act(() => button('다시 고르기', poll).click())
  act(() => button('뜬다', poll).click())
  expect(JSON.parse(localStorage.getItem('firstpeng.poll.v1')!)).toEqual({
    'mini-dessert': 'down',
    'current-food': 'up',
    'current-fashion': 'up',
  })
})
