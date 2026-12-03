import { useLayoutEffect, useRef, useState } from 'react'
import { CircleHelp, X } from 'lucide-react'
import { Link, matchPath, Route, Routes, useLocation } from 'react-router-dom'
import Detail from './Detail'
import TrackedTrends from './TrackedTrends'
import { rankTrends } from './engine'
import Home from './Home'
import { ForecastProvider, useForecast } from './ForecastProvider'
import Lab, { getLabTab } from './Lab'
import Tour, { type TourStep } from './Tour'
import {
  getDetailTourSteps,
  homeTourSteps,
  labParticipantTourSteps,
  labRequestTourSteps,
} from './tour-steps'
import ViewSettings from './ViewSettings'

const tourStorageKey = 'firstpeng.tour.v1'
type TourScreen = 'home' | 'detail' | 'labRequest' | 'labJoin'
type TourStatus = Partial<Record<TourScreen, 'done'>>
type TourProgress = TourStatus & { chips?: TourStatus }

const detailTours = new Map(
  rankTrends().map(({ id, landing }) => [id, getDetailTourSteps(landing)]),
)

function readTourProgress(): TourProgress {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(tourStorageKey) ?? '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored)
      ? stored as TourProgress
      : {}
  } catch {
    return {}
  }
}

function getPageTour(pathname: string, search: string, liveScore?: number | null): { screen: TourScreen; steps: readonly TourStep[] } | undefined {
  if (pathname === '/') return { screen: 'home', steps: homeTourSteps }
  if (matchPath('/lab', pathname)) {
    const tab = getLabTab(new URLSearchParams(search).get('tab'))
    return tab === 'join'
      ? { screen: 'labJoin', steps: labParticipantTourSteps }
      : { screen: 'labRequest', steps: labRequestTourSteps }
  }
  const id = matchPath('/trend/:id', pathname)?.params.id
  const steps = id ? (liveScore !== undefined ? getDetailTourSteps(liveScore) : detailTours.get(id)) : undefined
  return steps ? { screen: 'detail', steps } : undefined
}

function PageFocus() {
  const { pathname, hash } = useLocation()

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    const heading = document.querySelector<HTMLHeadingElement>('main h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }

    if (hash === '#prediction') {
      const prediction = document.getElementById('prediction')
      prediction?.scrollIntoView({ block: 'start' })
      prediction?.focus({ preventScroll: true })
    }
  }, [pathname, hash])

  return null
}

function MissingPage() {
  return (
    <main className="site-shell missing-page">
      <h1>페이지를 찾을 수 없어요</h1>
      <Link to="/">홈으로 돌아가기</Link>
    </main>
  )
}

export default function App() {
  const { pathname } = useLocation()
  return <ForecastProvider enabled={pathname === '/' || pathname.startsWith('/trend/')}><AppContent /></ForecastProvider>
}

function AppContent() {
  const { pathname, search } = useLocation()
  const forecast = useForecast()
  const trendId = matchPath('/trend/:id', pathname)?.params.id
  const pageTour = getPageTour(pathname, search, trendId ? forecast.findTrend(trendId)?.landing : undefined)
  const screen = pageTour?.screen
  const [progress, setProgress] = useState(readTourProgress)
  const [tourRequest, setTourRequest] = useState<{ path: string; screen: TourScreen; count: number }>()
  const helpButton = useRef<HTMLButtonElement>(null)
  const previousLocation = useRef({ pathname, screen })
  const manualTour = tourRequest?.path === pathname && tourRequest.screen === screen
    ? tourRequest
    : undefined
  const tourOpen = Boolean(screen && (
    manualTour || (screen === 'home' && progress.home !== 'done')
  ))
  const showHint = screen && screen !== 'home'
    && progress[screen] !== 'done'
    && progress.chips?.[screen] !== 'done'
    && !tourOpen

  function saveProgress(nextProgress: TourProgress) {
    setProgress(nextProgress)
    try {
      localStorage.setItem(tourStorageKey, JSON.stringify(nextProgress))
    } catch {
      // Keep progress for the visit when browser storage is unavailable.
    }
  }

  useLayoutEffect(() => {
    const previous = previousLocation.current
    if (previous.pathname !== pathname || previous.screen !== screen) {
      previousLocation.current = { pathname, screen }
      setTourRequest(undefined)
      if (previous.screen === 'home' && progress.home !== 'done') saveProgress({ ...progress, home: 'done' })
    }
  }, [pathname, progress, screen])

  function startTour() {
    if (!screen) return
    setTourRequest((previous) => ({ path: pathname, screen, count: (previous?.count ?? 0) + 1 }))
  }

  function closeTour() {
    if (!pageTour) return
    saveProgress({ ...progress, [pageTour.screen]: 'done' })
    setTourRequest(undefined)
    if (manualTour) {
      helpButton.current?.focus()
    } else {
      document.querySelector<HTMLHeadingElement>('main h1')?.focus()
    }
  }

  function dismissHint() {
    if (!pageTour) return
    saveProgress({ ...progress, chips: { ...progress.chips, [pageTour.screen]: 'done' } })
    helpButton.current?.focus()
  }

  return (
    <>
      <header className="site-header">
        <div className="site-shell site-header-inner">
          <Link className="site-logo" to="/" aria-label="퍼스트펭 홈">
            <img src="/mascot/peng-basic.png" alt="" width="32" height="32" />
            <span>FIRST PENG<span className="text-brand">.</span></span>
          </Link>
          <div className="site-header-actions">
            <ViewSettings />
            {pageTour && (
              <button
                ref={helpButton}
                type="button"
                className="site-tour-button"
                aria-label="이 화면 둘러보기"
                aria-haspopup="dialog"
                aria-expanded={tourOpen}
                onClick={startTour}
              >
                <CircleHelp size={21} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>
      {showHint && (
        <aside className="site-shell site-tour-hint" aria-label="둘러보기 안내">
          <div className="site-tour-chip">
            <button type="button" onClick={startTour}>처음이세요? 30초 둘러보기</button>
            <button type="button" aria-label="둘러보기 안내 닫기" onClick={dismissHint}>
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/trend/:id" element={<Detail />} />
        <Route path="/observed" element={<TrackedTrends />} />
        <Route path="/observed/:id" element={<TrackedTrends />} />
        <Route path="/lab" element={<Lab />} />
        <Route path="*" element={<MissingPage />} />
      </Routes>
      <PageFocus />
      {pageTour && tourOpen && (
        <Tour key={`${pathname}-${screen}-${manualTour?.count ?? 0}`} steps={pageTour.steps} onClose={closeTour} />
      )}
      <footer className="site-footer">
        <div className="site-shell site-footer-inner">
          <span className="site-footer-name">퍼스트펭</span>
        </div>
      </footer>
    </>
  )
}
