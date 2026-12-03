import { googleTrendObservations } from './google-trends-observations'
import './google-trend-observations.css'

type ObservationSeries = (typeof googleTrendObservations)[number]['series'][number]

const dateFormatter = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'UTC' })
const monthDayFormatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const millisecondsPerDay = 86_400_000
const chartWidth = 220
const chartHeight = 56
const chartInset = 3

function formatDate(date: string) {
  return dateFormatter.format(new Date(date))
}

export function DailyChart({ series }: { series: ObservationSeries }) {
  const values = series.values
  const latest = values.at(-1)
  const highest = Math.max(...values)
  const peakDay = new Date(Date.parse(series.startDate) + values.indexOf(highest) * millisecondsPerDay)
  const zeroDays = values.filter((value) => value === 0).length
  const intervals = Math.max(1, values.length - 1)
  const points = values.map((value, index) => (
    `${chartInset + index * (chartWidth - 2 * chartInset) / intervals},${chartInset + (100 - value) * (chartHeight - 2 * chartInset) / 100}`
  )).join(' ')

  return (
    <figure className="google-observation-chart">
      <div className="google-observation-plot">
        <div className="google-observation-scale" aria-hidden="true"><span>100</span><span>0</span></div>
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${series.market} ${series.keyword}의 ${values.length}일간 상대 검색 관심도`}
        >
          <path
            className="google-observation-guide"
            d={`M0,${chartInset} H${chartWidth} M0,${chartHeight - chartInset} H${chartWidth}`}
            vectorEffect="non-scaling-stroke"
          />
          <polyline className="google-observation-line" points={points} vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <figcaption className="google-observation-meta">
        최고 <strong>{highest}</strong> ({monthDayFormatter.format(peakDay)}) · 마지막 날 <strong>{latest}</strong>
        {' · '}0으로 표시된 날 <strong>{zeroDays}일</strong>
      </figcaption>
    </figure>
  )
}

export default function GoogleTrendObservations() {
  return (
    <details className="google-observations">
      <summary>첨부된 Google Trends 관측</summary>
      <div className="google-observations-content">
        <p className="google-observation-meta">
          검색 관심도는 지역과 검색어별로 가장 높았던 날을 100으로 두고 0~100 범위로 따로 환산해요.
          검색량이 너무 적은 날도 0으로 표시될 수 있어요.
        </p>
        {googleTrendObservations.map(({ title, series }) => (
          <section className="google-observation-topic" key={title}>
            <h3>{title}</h3>
            <div className="google-observation-series">
              {series.map((entry) => (
                <article className="google-observation-card" key={entry.geo}>
                  <h4>{entry.market}</h4>
                  <p className="google-observation-meta">검색어 <strong>{entry.keyword}</strong></p>
                  <p className="google-observation-meta">
                    <time dateTime={entry.startDate}>{formatDate(entry.startDate)}</time>
                    {' ~ '}
                    <time dateTime={entry.endDate}>{formatDate(entry.endDate)}</time>
                  </p>
                  <DailyChart series={entry} />
                  <a
                    href={entry.sourceUrl}
                    aria-label={`${entry.market} ${entry.keyword}의 Google Trends 출처 보기`}
                  >
                    Google Trends 출처
                  </a>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </details>
  )
}
