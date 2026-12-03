import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { costLabels, timeLabels, useLabels } from './engine/labels'
import { matchRankedTrends, type MatchableForecast, type MatchBudget, type MatchConditions } from './engine/match'
import type { Time, Use } from './engine/types'
import './match.css'

const storageKey = 'firstpeng.conditions.v1'
const useOptions = Object.keys(useLabels) as Use[]
const timeOptions: readonly Time[] = [0, 1, 2, 3]
const budgetOptions: readonly MatchBudget[] = [0, 1, 2]

function readConditions(): MatchConditions {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (!saved || typeof saved !== 'object') return {}
    const { use, time, budget } = saved as Record<string, unknown>
    return {
      use: useOptions.find((value) => value === use),
      time: timeOptions.find((value) => value === time),
      budget: budgetOptions.find((value) => value === budget),
    }
  } catch {
    return {}
  }
}

function MatchOptions<Value extends string | number>({ title, values, labels, selected, onSelect }: {
  title: string
  values: readonly Value[]
  labels: Readonly<Record<Value, string>>
  selected?: Value
  onSelect: (value: Value) => void
}) {
  return (
    <fieldset className="match-options">
      <legend>{title}</legend>
      <div className="match-chips">
        {values.map((value) => (
          <button key={value} type="button" aria-pressed={value === selected} onClick={() => onSelect(value)}>
            {labels[value]}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export default function MatchPanel({ open, rankings, homeSearch }: {
  open: boolean
  rankings: readonly MatchableForecast[]
  homeSearch: string
}) {
  const [conditions, setConditions] = useState(readConditions)
  const heading = useRef<HTMLHeadingElement>(null)
  const { matches, rankedCount, unverifiedCount } = matchRankedTrends(rankings, conditions)

  useLayoutEffect(() => {
    if (open) heading.current?.focus()
  }, [open])

  function select<Key extends keyof MatchConditions>(key: Key, value: MatchConditions[Key]) {
    const next = { ...conditions, [key]: conditions[key] === value ? undefined : value }
    setConditions(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Keep the choices working when this browser blocks storage.
    }
  }

  return (
    <section id="match-panel" className="match-panel" aria-labelledby="match-title" hidden={!open}>
      <h2 id="match-title" ref={heading} tabIndex={-1}>맞춤 탐색</h2>
      <div className="match-panel-content">
        <div className="match-filters">
          <MatchOptions title="활용 목적" values={useOptions} labels={useLabels} selected={conditions.use} onSelect={(value) => select('use', value)} />
          <MatchOptions title="쓸 수 있는 시간" values={timeOptions} labels={timeLabels} selected={conditions.time} onSelect={(value) => select('time', value)} />
          <MatchOptions title="초기 예산" values={budgetOptions} labels={costLabels} selected={conditions.budget} onSelect={(value) => select('budget', value)} />
        </div>
        <div className="match-results" aria-live="polite" aria-atomic="true">
          <p>조건에 맞는 트렌드 <strong>{matches.length}개</strong></p>
          {matches.length ? (
            <ol>
              {matches.slice(0, 3).map(({ id, name }) => (
                <li key={id}><Link to={`/trend/${id}`} state={{ homeSearch }}>{name}</Link></li>
              ))}
            </ol>
          ) : rankedCount === 0 ? (
            <p>비교 가능한 상륙 순위 자료가 모이면 결과를 보여드려요.</p>
          ) : unverifiedCount === 0 ? <p>조건을 하나 풀어 보세요.</p> : null}
          {unverifiedCount > 0 && (
            <p>선택한 조건을 확인할 자료가 부족한 트렌드 {unverifiedCount}개는 보류했어요.</p>
          )}
        </div>
      </div>
    </section>
  )
}
