import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './tour.css'

export interface TourStep {
  target: string
  title: string
  body: string | readonly string[]
}

interface TourProps {
  steps: readonly TourStep[]
  onClose: () => void
}

interface AvailableStep {
  step: TourStep
  target: HTMLElement
  index: number
}

const gutter = 16
const gap = 12
const highlightOffset = 6
const maxPanelWidth = 320

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function getViewport() {
  const visual = window.visualViewport
  const top = visual?.offsetTop ?? 0
  const left = visual?.offsetLeft ?? 0
  const width = Math.min(document.documentElement.clientWidth, visual?.width || Infinity)
  const height = Math.min(document.documentElement.clientHeight, visual?.height || Infinity)
  return { top, left, width, height, right: left + width, bottom: top + height }
}

function reducedMotion() {
  const preference = document.documentElement.dataset.reduceMotion
  return preference === undefined
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : preference === 'true'
}

function scrollForTarget(target: HTMLElement, desiredPanelHeight: number) {
  const viewport = getViewport()
  const rect = target.getBoundingClientRect()
  const root = document.scrollingElement
  if (!root) return { panelHeight: 0, scrolling: false }

  const usableHeight = viewport.height - 2 * gutter - gap
  const minimumTargetHeight = Math.min(rect.height, 64, usableHeight / 3)
  const panelHeight = Math.min(desiredPanelHeight, usableHeight - minimumTargetHeight)
  const targetHeight = Math.min(rect.height, usableHeight - panelHeight)

  // Compute the scroll intervals that keep the panel beside the target.
  const aboveMin = rect.top + targetHeight - viewport.bottom + gutter
  const aboveMax = rect.top - gap - panelHeight - viewport.top - gutter
  const belowMin = rect.bottom + gap + panelHeight - viewport.bottom + gutter
  const belowMax = rect.bottom - targetHeight - viewport.top - gutter

  const scrollMin = -window.scrollY
  const scrollMax = Math.max(0, root.scrollHeight - window.innerHeight - window.scrollY)
  const above = clamp(clamp(0, aboveMin, aboveMax), scrollMin, scrollMax)
  const below = clamp(clamp(0, belowMin, belowMax), scrollMin, scrollMax)
  const aboveFits = above >= aboveMin && above <= aboveMax
  const belowFits = below >= belowMin && below <= belowMax

  let delta: number
  if (aboveFits && belowFits) delta = Math.abs(above) < Math.abs(below) ? above : below
  else if (aboveFits) delta = above
  else if (belowFits) delta = below
  else delta = clamp(rect.top - viewport.top - gutter, scrollMin, scrollMax)

  const scrolling = Math.abs(delta) >= 1
  if (scrolling) {
    window.scrollBy({ top: delta, behavior: reducedMotion() ? 'instant' : 'smooth' })
  }
  const roomAfterScroll = Math.max(
    rect.top - delta - viewport.top - gutter - gap,
    viewport.bottom - gutter - gap - rect.bottom + delta,
  )
  return { panelHeight: Math.max(0, Math.min(panelHeight, roomAfterScroll)), scrolling }
}

export function Tour({ steps, onClose }: TourProps) {
  const [available, setAvailable] = useState<AvailableStep[]>([])
  const [selected, setSelected] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelContentRef = useRef<HTMLDivElement>(null)
  const highlightRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  const titleId = useId()
  const bodyId = useId()

  useLayoutEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useLayoutEffect(() => {
    function refreshTargets() {
      const matched = steps.flatMap((step, index) => {
        const targets = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(step.target)}"]`)
        const target = Array.from(targets).find((candidate) => candidate.getClientRects().length > 0)
        return target ? [{ step, target, index }] : []
      })

      if (matched.length === 0) {
        onCloseRef.current()
        return
      }

      setAvailable((previous) => (
        previous.length === matched.length
          && previous.every((item, index) => item.step === matched[index].step && item.target === matched[index].target)
          ? previous
          : matched
      ))
      setSelected((current) => (
        (matched.find((item) => item.index >= current) ?? matched[matched.length - 1]).index
      ))
    }

    refreshTargets()
    const main = document.querySelector('main')
    const observer = new MutationObserver(refreshTargets)
    if (main) observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-tour', 'hidden'] })
    window.addEventListener('resize', refreshTargets)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', refreshTargets)
    }
  }, [steps])

  const index = available.findIndex((item) => item.index === selected)
  const active = available[index]
  const isLast = index === available.length - 1

  useLayoutEffect(() => {
    const panel = panelRef.current
    const content = panelContentRef.current
    const highlight = highlightRef.current
    if (!active || !panel || !content || !highlight) return

    const { target } = active
    let frame = 0
    let shouldFocus = true

    const setPanelWidth = () => {
      const { width } = getViewport()
      panel.style.width = `${Math.max(0, Math.min(maxPanelWidth, width - 2 * gutter))}px`
    }

    setPanelWidth()
    content.scrollTop = 0
    const initial = scrollForTarget(target, content.scrollHeight + 2)

    const position = () => {
      if (!target.isConnected) return
      setPanelWidth()
      const viewport = getViewport()
      const rect = target.getBoundingClientRect()
      const width = panel.offsetWidth
      const fullHeight = content.scrollHeight + 2
      const leftLimit = viewport.left + gutter
      const rightLimit = viewport.right - gutter
      const topLimit = viewport.top + gutter
      const bottomLimit = viewport.bottom - gutter
      const roomAbove = Math.max(0, Math.min(rect.top - gap, bottomLimit) - topLimit)
      const roomBelow = Math.max(0, bottomLimit - Math.max(rect.bottom + gap, topLimit))
      const side = roomBelow >= fullHeight || (roomAbove < fullHeight && roomBelow >= roomAbove) ? 'below' : 'above'
      const room = side === 'below' ? roomBelow : roomAbove
      const maxHeight = Math.max(0, Math.floor(room))
      const center = (rect.left + rect.right) / 2
      const left = clamp(center - width / 2, leftLimit, rightLimit - width)
      const height = Math.min(fullHeight, maxHeight)
      const top = side === 'below'
        ? Math.max(topLimit, rect.bottom + gap)
        : Math.min(bottomLimit, rect.top - gap) - height
      const detached = side === 'below' ? rect.bottom + gap < topLimit : rect.top - gap > bottomLimit

      panel.style.left = `${left}px`
      panel.style.top = `${top}px`
      content.style.maxHeight = `${Math.max(0, maxHeight - 2)}px`
      panel.style.setProperty('--tour-tail-left', `${clamp(center - left, 14, width - 14)}px`)
      panel.dataset.side = side
      panel.dataset.detached = String(detached)
      const ready = !shouldFocus || ((!initial.scrolling || !detached)
        && maxHeight + 2 >= Math.min(initial.panelHeight, fullHeight))
      const visible = maxHeight >= 64 && ready
      panel.style.visibility = visible ? 'visible' : 'hidden'

      const highlightLeft = Math.max(viewport.left, rect.left - highlightOffset)
      const highlightTop = Math.max(viewport.top, rect.top - highlightOffset)
      const highlightRight = Math.min(viewport.right, rect.right + highlightOffset)
      const highlightBottom = Math.min(viewport.bottom, rect.bottom + highlightOffset)
      highlight.style.left = `${highlightLeft}px`
      highlight.style.top = `${highlightTop}px`
      highlight.style.width = `${Math.max(0, highlightRight - highlightLeft)}px`
      highlight.style.height = `${Math.max(0, highlightBottom - highlightTop)}px`
      highlight.style.visibility = highlightRight > highlightLeft && highlightBottom > highlightTop ? 'visible' : 'hidden'

      if (shouldFocus && visible) {
        const next = nextRef.current
        next?.focus({ preventScroll: true })
        if (next && next.getBoundingClientRect().bottom > content.getBoundingClientRect().bottom) {
          content.scrollTop = content.scrollHeight
        }
        shouldFocus = false
      }
    }

    function schedulePosition() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        position()
      })
    }

    position()

    const observer = new ResizeObserver(schedulePosition)
    observer.observe(target)
    observer.observe(content)
    observer.observe(document.body)
    const siteHeader = document.querySelector('.site-header')
    if (siteHeader) observer.observe(siteHeader)
    window.addEventListener('scroll', schedulePosition, { passive: true, capture: true })
    window.addEventListener('resize', schedulePosition)
    window.visualViewport?.addEventListener('scroll', schedulePosition)
    window.visualViewport?.addEventListener('resize', schedulePosition)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedulePosition, true)
      window.removeEventListener('resize', schedulePosition)
      window.visualViewport?.removeEventListener('scroll', schedulePosition)
      window.visualViewport?.removeEventListener('resize', schedulePosition)
    }
  }, [active])

  function next() {
    if (isLast) onCloseRef.current()
    else if (available[index + 1]) setSelected(available[index + 1].index)
  }

  useEffect(() => {
    if (!active) return

    function handleKeys(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.target instanceof HTMLElement
        && event.target.closest('[data-view-settings], [data-view-settings-panel]')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.target instanceof HTMLElement
        && event.target.closest('input, textarea, select, [contenteditable="true"]')) return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (isLast) onCloseRef.current()
        else setSelected(available[index + 1].index)
      }
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault()
        setSelected(available[index - 1].index)
      }
    }

    document.addEventListener('keydown', handleKeys)
    return () => document.removeEventListener('keydown', handleKeys)
  }, [active, available, index, isLast])

  if (!active) return null

  const { step } = active
  return createPortal(
    <>
      <div ref={highlightRef} className="tour-highlight" aria-hidden="true" />
      <div
        ref={panelRef}
        className="tour-coachmark"
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
      >
        <div ref={panelContentRef} className="tour-coachmark-content">
          <div className="tour-coachmark-title">
            <img src="/mascot/peng-explore.png" width={40} height={40} alt="" />
            <h2 id={titleId}>{step.title}</h2>
          </div>
          <div className="tour-coachmark-body" id={bodyId}>
            {typeof step.body === 'string'
              ? <p>{step.body}</p>
              : step.body.map((sentence) => <p key={sentence}>{sentence}</p>)}
          </div>
          <div className="tour-coachmark-actions">
            <span className="tour-coachmark-count" aria-hidden="true">{index + 1} / {available.length}</span>
            <button type="button" className="tour-skip" onClick={onClose}>건너뛰기</button>
            <button type="button" className="tour-next" ref={nextRef} onClick={next}>
              {isLast ? '시작하기' : '다음'}
            </button>
          </div>
        </div>
      </div>
      <span className="sr-only" aria-live="polite">{index + 1} / {available.length} 단계</span>
    </>,
    document.body,
  )
}

export default Tour
