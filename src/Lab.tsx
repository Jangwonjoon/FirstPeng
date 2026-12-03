import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { labBadgeThresholds, sampleLabRecruitment, sampleLabReport } from './engine'
import './lab.css'

type LabTab = 'request' | 'join'

const labTabs = [
  { id: 'request', label: '의뢰하기' },
  { id: 'join', label: '참여하고 1,000P 받기' },
] as const

const requestSteps = [
  {
    title: '의뢰',
    description: '대상 소비자, 질문, 모집 인원을 정해요.',
  },
  {
    title: '모집·사용',
    description: '참여자가 약 5분 동안 써 보고 답해요. 연락처는 받지 않아요.',
  },
  {
    title: '결과 리포트',
    description: '유효 응답을 모아 어떤 반응이 있었는지 보여드려요.',
  },
]

function LabHero() {
  return (
    <header className="lab-hero">
      <img src="/mascot/peng-lab.png" alt="실험 도구를 든 펭이" width="104" height="104" />
      <div className="lab-hero-copy">
        <p className="lab-hero-badge">예보 다음 단계</p>
        <h1 tabIndex={-1}>출시 전에, 진짜 소비자에게 먼저</h1>
      </div>
      <p className="lab-hero-description">
        트렌드로 만든 메뉴·상품·서비스를 대상 소비자 30명 이상에게 써 보게 하고, 써볼 의향과 적정 가격을 리포트로 받아요.
      </p>
    </header>
  )
}

function DemoAction({ label, message, target }: { label: string; message: string; target?: string }) {
  const [visible, setVisible] = useState(false)
  const dismissTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(dismissTimer.current), [])

  function showToast() {
    window.clearTimeout(dismissTimer.current)
    setVisible(true)
    dismissTimer.current = window.setTimeout(() => setVisible(false), 6000)
  }

  return (
    <div className="lab-demo-action">
      <button className="lab-action" type="button" data-tour={target} onClick={showToast}>
        {label}
      </button>
      <p className={visible ? 'lab-toast' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
        {visible && message}
      </p>
    </div>
  )
}

function LabSteps() {
  return (
    <section className="lab-section" aria-labelledby="lab-steps-title" data-tour="lab-steps">
      <h2 id="lab-steps-title">이렇게 진행돼요</h2>
      <ol className="lab-steps" role="list">
        {requestSteps.map(({ title, description }, index) => (
          <li key={title}>
            <span className="lab-step-number" aria-hidden="true">{index + 1}</span>
            <div>
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function LabReport() {
  const report = sampleLabReport
  const metrics = [
    { label: '써볼 의향', value: `${report.useIntentPercent}%` },
    { label: '돈을 낼 의향', value: `${report.payIntentPercent}%` },
    { label: '추천 의향', value: `${report.recommendIntentPercent}%` },
    { label: '적정 가격 중앙값', value: `${report.medianPriceWon.toLocaleString('ko-KR')}원` },
  ]

  return (
    <section className="lab-section" aria-labelledby="lab-report-title">
      <div className="lab-section-heading" data-tour="lab-report">
        <h2 id="lab-report-title">결과 리포트</h2>
        <span className="lab-example">예시</span>
      </div>
      <div className="lab-card lab-report">
        <div>
          <h3>{report.title}</h3>
          <p className="lab-meta">{report.audience} · 유효 응답 {report.validCount}/{report.targetCount}명</p>
        </div>
        <dl className="lab-report-metrics">
          {metrics.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="lab-feedback">
          <h3>자유 의견 요약</h3>
          <ul>
            {report.feedbackSummaries.map((feedback) => <li key={feedback}>{feedback}</li>)}
          </ul>
        </div>
        {report.badgeEligible && (
          <div className="lab-report-badge">
            <img src="/mascot/peng-success.png" alt="" width="64" height="64" loading="lazy" />
            <div>
              <p className="lab-badge"><span aria-hidden="true">✓ </span>검증 통과</p>
              <p className="lab-meta">
                표본 {report.validCount}명 · {report.badgeAudience} · {report.reportDateLabel} · 품질·안전을 보증하지 않아요
              </p>
            </div>
          </div>
        )}
      </div>
      <p className="lab-meta">
        유효 응답 {labBadgeThresholds.validCount}명 이상이고 써볼 의향이 {labBadgeThresholds.useIntentPercent}% 이상이면 검증을 통과해요.
      </p>
    </section>
  )
}

function LabPrice() {
  return (
    <section className="lab-card lab-price" aria-labelledby="lab-price-title" data-tour="lab-price">
      <h2 id="lab-price-title" className="lab-meta">검증 비용 예시</h2>
      <p className="lab-price-value"><span>99,000원</span>부터</p>
      <p className="lab-description">기준을 통과하지 못하면 돌려드려요.</p>
      <DemoAction label="검증 의뢰하기" message="데모에서는 의뢰를 받지 않아요. 예시 리포트를 확인해 주세요" />
    </section>
  )
}

function LabRecruit() {
  const recruitment = sampleLabRecruitment

  return (
    <section className="lab-card lab-recruit" aria-labelledby="lab-recruit-title" data-tour="lab-recruit">
      <div className="lab-section-heading">
        <p className="lab-recruit-label">모집 중</p>
        <span className="lab-example">예시</span>
      </div>
      <h2 id="lab-recruit-title">{recruitment.title}</h2>
      <p className="lab-description">
        {recruitment.audience} · 약 {recruitment.durationMinutes}분 · {recruitment.points.toLocaleString('ko-KR')}P
      </p>
      <div className="lab-recruit-progress">
        <progress
          value={recruitment.joinedCount}
          max={recruitment.targetCount}
          aria-label="모집 진행률"
          aria-valuetext={`${recruitment.targetCount}명 중 ${recruitment.joinedCount}명 모집`}
        />
        <p className="lab-meta">{recruitment.joinedCount}/{recruitment.targetCount}명</p>
      </div>
      <DemoAction label="참여하기" message="1,000P 적립 예시예요" target="lab-join" />
    </section>
  )
}

export function getLabTab(value: string | null): LabTab {
  return value === 'join' ? 'join' : 'request'
}

export default function Lab() {
  const [params, setParams] = useSearchParams()
  const tab = getLabTab(params.get('tab'))

  function changeTab(nextTab: LabTab) {
    if (params.get('tab') === nextTab) return
    const nextParams = new URLSearchParams(params)
    nextParams.set('tab', nextTab)
    setParams(nextParams, { preventScrollReset: true })
  }

  return (
    <main id="main-content" className="site-shell lab-page">
      <LabHero />
      <div className="lab-tabs" role="group" aria-label="검증 LAB 보기">
        {labTabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            aria-controls="lab-tab-content"
            onClick={() => changeTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div id="lab-tab-content" className="lab-tab-content" key={tab}>
        {tab === 'join' ? (
          <LabRecruit />
        ) : (
          <>
            <LabSteps />
            <LabReport />
            <LabPrice />
          </>
        )}
      </div>
    </main>
  )
}
