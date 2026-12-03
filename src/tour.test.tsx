// @vitest-environment happy-dom

import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const tourStorageKey = 'firstpeng.tour.v1'

let container: HTMLDivElement
let root: Root | undefined

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390)
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(844)
  localStorage.clear()
  container = document.body.appendChild(document.createElement('div'))
})

afterEach(() => {
  unmountHome()
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mountHome() {
  const appRoot = createRoot(container)
  root = appRoot
  act(() => {
    appRoot.render(
      <StrictMode>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </StrictMode>,
    )
  })
}

function unmountHome() {
  act(() => root?.unmount())
  root = undefined
}

function tourDialog() {
  return document.querySelector<HTMLElement>('[role="dialog"], dialog')
}

function tourButton(label: string, scope: ParentNode = document) {
  const button = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
    (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent?.trim()) === label,
  )
  expect(button, `Missing button: ${label}`).toBeDefined()
  return button!
}

function expectFirstStep() {
  const dialog = tourDialog()
  expect(dialog).not.toBeNull()
  expect(dialog && getComputedStyle(dialog).visibility).toBe('visible')
  expect(dialog?.querySelector('h2, h3')?.textContent?.trim()).toBe('오늘의 추천')
  expect(dialog?.textContent).toMatch(/\b1\s*\/\s*3\b/)
  return dialog!
}

describe('홈 둘러보기', () => {
  it('첫 방문에만 자동으로 열고 건너뛴 뒤 새로 열어도 유지해요', () => {
    mountHome()
    const dialog = expectFirstStep()

    act(() => tourButton('건너뛰기', dialog).click())
    expect(tourDialog()).toBeNull()
    expect(localStorage.getItem(tourStorageKey)).not.toBeNull()

    unmountHome()
    mountHome()
    expect(tourDialog()).toBeNull()
  })

  it('헤더 버튼으로 첫 단계부터 다시 열 수 있어요', () => {
    mountHome()
    act(() => tourButton('다음', expectFirstStep()).click())
    const dialog = tourDialog()
    expect(dialog?.textContent).toMatch(/\b2\s*\/\s*3\b/)
    act(() => tourButton('건너뛰기', dialog!).click())

    act(() => tourButton('이 화면 둘러보기').click())
    expectFirstStep()
  })

  it('Escape로 닫으면 새로 열어도 자동으로 시작하지 않아요', () => {
    mountHome()
    const dialog = expectFirstStep()

    act(() => {
      const focused = document.activeElement
      const target = focused && dialog.contains(focused) ? focused : dialog
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(tourDialog()).toBeNull()
    expect(localStorage.getItem(tourStorageKey)).not.toBeNull()

    unmountHome()
    mountHome()
    expect(tourDialog()).toBeNull()
  })
})
