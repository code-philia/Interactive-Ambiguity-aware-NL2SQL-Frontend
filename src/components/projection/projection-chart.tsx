import type { ChartSpec } from '../../services/nl2sql/types'

const WIDTH = 420
const HEIGHT = 210
const PADDING = 34
const COLORS = ['#337f55', '#4d76a8', '#b86b43', '#7b61a8', '#9a8a36']

export function ProjectionChart({ chart }: { chart: ChartSpec }) {
  const categoryField = chart.type === 'pie' ? chart.category!.field : chart.x!.field
  const valueField = chart.y![0]!.field
  const points = chart.values.map((row) => ({
    label: String(row[categoryField] ?? 'Unknown'),
    value: typeof row[valueField] === 'number' ? row[valueField] : 0,
  }))

  return (
    <section className="projection-chart" aria-labelledby={`${chart.id}-title`}>
      <div className="projection-section-heading">
        <div>
          <h4 id={`${chart.id}-title`}>{chart.title}</h4>
          {chart.description ? <p>{chart.description}</p> : null}
        </div>
      </div>
      {chart.type === 'pie'
        ? <PieGraphic points={points} />
        : <CartesianGraphic type={chart.type} points={points} />}
      <ul className="chart-legend" aria-label="Chart legend">
        {points.map((point, index) => (
          <li key={`${point.label}-${index}`}>
            <span style={{ backgroundColor: COLORS[index % COLORS.length] }} aria-hidden="true" />
            {point.label}: {point.value}
          </li>
        ))}
      </ul>
      <details className="chart-data-details">
        <summary>View chart data</summary>
        <table>
          <thead><tr><th>{chart.type === 'pie' ? chart.category!.label : chart.x!.label}</th><th>{chart.y![0]!.label}</th></tr></thead>
          <tbody>
            {points.map((point, index) => <tr key={index}><td>{point.label}</td><td>{point.value}</td></tr>)}
          </tbody>
        </table>
      </details>
    </section>
  )
}

function CartesianGraphic({
  type,
  points,
}: {
  type: 'bar' | 'line' | 'scatter'
  points: Array<{ label: string; value: number }>
}) {
  const max = Math.max(1, ...points.map((point) => point.value))
  const availableWidth = WIDTH - PADDING * 2
  const availableHeight = HEIGHT - PADDING * 2
  const step = availableWidth / Math.max(1, points.length)
  const coordinates = points.map((point, index) => ({
    ...point,
    x: PADDING + step * index + step / 2,
    y: HEIGHT - PADDING - (point.value / max) * availableHeight,
  }))

  return (
    <svg className="chart-graphic" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${type} chart`}>
      <line x1={PADDING} y1={HEIGHT - PADDING} x2={WIDTH - PADDING} y2={HEIGHT - PADDING} className="chart-axis" />
      {type === 'line' ? (
        <polyline
          points={coordinates.map((point) => `${point.x},${point.y}`).join(' ')}
          className="chart-line"
          fill="none"
        />
      ) : null}
      {coordinates.map((point, index) => type === 'bar' ? (
        <g key={`${point.label}-${index}`}>
          <rect
            x={point.x - step * 0.3}
            y={point.y}
            width={Math.max(8, step * 0.6)}
            height={HEIGHT - PADDING - point.y}
            fill={COLORS[index % COLORS.length]}
            rx="4"
          />
          <text x={point.x} y={point.y - 7} textAnchor="middle">{point.value}</text>
        </g>
      ) : (
        <circle
          key={`${point.label}-${index}`}
          cx={point.x}
          cy={point.y}
          r={type === 'scatter' ? 6 : 4}
          fill={COLORS[index % COLORS.length]}
        />
      ))}
    </svg>
  )
}

function PieGraphic({ points }: { points: Array<{ label: string; value: number }> }) {
  const total = Math.max(1, points.reduce((sum, point) => sum + point.value, 0))
  let offset = 0
  return (
    <svg className="chart-graphic chart-pie" viewBox="0 0 220 220" role="img" aria-label="Pie chart">
      {points.map((point, index) => {
        const length = point.value / total * 100
        const currentOffset = offset
        offset += length
        return (
          <circle
            key={`${point.label}-${index}`}
            cx="110"
            cy="110"
            r="72"
            fill="none"
            stroke={COLORS[index % COLORS.length]}
            strokeWidth="56"
            pathLength="100"
            strokeDasharray={`${length} ${100 - length}`}
            strokeDashoffset={-currentOffset}
            transform="rotate(-90 110 110)"
          />
        )
      })}
    </svg>
  )
}
