import { useEffect, useMemo, useRef, useState } from 'react'

import { formatDate, formatNumber } from '../../shared/format.ts'
import { seriesColor } from '../../shared/palette.ts'
import type { EpiCurve as Curve } from './api.ts'
import { MEASURES, type Measure } from './measures.ts'

const HEIGHT = 260
const MARGIN = { top: 12, right: 12, bottom: 28, left: 48 }

function niceMax(value: number): number {
  if (value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * magnitude) return step * magnitude
  return 10 * magnitude
}

function periodLabel(period: string, interval: string): string {
  const date = new Date(`${period}T00:00:00Z`)
  if (interval === 'month') return date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** FR-12: case counts (or events) over time, stacked by disease. */
export function EpiCurve({ curve, measure, allDiseases }: { curve: Curve; measure: Measure; allDiseases: string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)

  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // values[periodIndex][disease] = number
  const { values, totals } = useMemo(() => {
    const index = new Map(curve.periods.map((p, i) => [p, i]))
    const rows: Record<string, number>[] = curve.periods.map(() => ({}))
    for (const point of curve.points) {
      const i = index.get(point.period)
      if (i !== undefined) rows[i][point.disease] = point[measure]
    }
    return { values: rows, totals: rows.map((row) => Object.values(row).reduce((a, b) => a + b, 0)) }
  }, [curve, measure])

  const diseases = curve.diseases
  if (curve.periods.length === 0) return <p className="empty">No dated events match these filters.</p>

  const innerWidth = width - MARGIN.left - MARGIN.right
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const max = niceMax(Math.max(...totals))
  const slot = innerWidth / curve.periods.length
  const barWidth = Math.max(2, Math.min(28, slot - 2))
  const y = (v: number) => innerHeight - (v / max) * innerHeight
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const labelEvery = Math.ceil(curve.periods.length / Math.max(1, Math.floor(innerWidth / 70)))
  const measureLabel = MEASURES.find((m) => m.id === measure)!.label

  return (
    <div className="chart" ref={box}>
      <div className="chart-head">
        {diseases.length > 1 && (
          <ul className="legend" aria-label="Diseases">
            {diseases.map((name) => (
              <li key={name}>
                <span className="key" style={{ background: seriesColor(allDiseases, name) }} />
                {name || 'Unknown'}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="link-button" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <div className="table-scroll">
          <table className="data compact">
            <thead>
              <tr>
                <th>{curve.interval === 'month' ? 'Month' : curve.interval === 'day' ? 'Day' : 'Week of'}</th>
                {diseases.map((name) => (
                  <th key={name} className="num">
                    {name}
                  </th>
                ))}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {curve.periods.map((period, i) => (
                <tr key={period}>
                  <td>{formatDate(period)}</td>
                  {diseases.map((name) => (
                    <td key={name} className="num">
                      {formatNumber(values[i][name] ?? 0)}
                    </td>
                  ))}
                  <td className="num">{formatNumber(totals[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-plot">
          <svg width={width} height={HEIGHT} role="img" aria-label={`${measureLabel} per ${curve.interval}, by disease`}>
            <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
              {ticks.map((tick) => (
                <g key={tick} transform={`translate(0,${y(tick)})`}>
                  <line x2={innerWidth} className="grid" />
                  <text x={-8} dy="0.32em" textAnchor="end" className="axis-label">
                    {formatNumber(Math.round(tick))}
                  </text>
                </g>
              ))}
              {curve.periods.map((period, i) => {
                const x = i * slot + (slot - barWidth) / 2
                let top = innerHeight
                const segments = diseases
                  .filter((name) => (values[i][name] ?? 0) > 0)
                  .map((name) => {
                    const h = ((values[i][name] ?? 0) / max) * innerHeight
                    top -= h
                    return { name, y: top, h }
                  })
                return (
                  <g key={period} className={hover === i ? 'bar hovered' : 'bar'}>
                    {segments.map((s, k) => {
                      const last = k === segments.length - 1
                      const gap = k > 0 ? 2 : 0 // surface gap between stacked fills
                      const h = Math.max(0, s.h - gap)
                      const r = last ? Math.min(4, barWidth / 2, h) : 0
                      return (
                        <path
                          key={s.name}
                          fill={seriesColor(allDiseases, s.name)}
                          d={`M${x},${s.y + h}V${s.y + r}q0,${-r} ${r},${-r}H${x + barWidth - r}q${r},0 ${r},${r}V${s.y + h}Z`}
                        />
                      )
                    })}
                    {(i % labelEvery === 0 || i === curve.periods.length - 1) && (
                      <text x={i * slot + slot / 2} y={innerHeight + 18} textAnchor="middle" className="axis-label">
                        {periodLabel(period, curve.interval)}
                      </text>
                    )}
                    <rect
                      x={i * slot}
                      width={slot}
                      height={innerHeight}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`${formatDate(period)}: ${formatNumber(totals[i])}`}
                      onPointerEnter={() => setHover(i)}
                      onPointerLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                    />
                  </g>
                )
              })}
              <line y1={innerHeight} y2={innerHeight} x2={innerWidth} className="baseline" />
            </g>
          </svg>
          {hover !== null && (
            <div
              className="tooltip"
              style={{
                left: Math.min(width - 200, MARGIN.left + hover * slot + slot / 2 + 12),
                top: MARGIN.top,
              }}
            >
              <div className="tooltip-title">
                {curve.interval === 'week' ? 'Week of ' : ''}
                {formatDate(curve.periods[hover])}
              </div>
              <div className="tooltip-row total">
                <strong>{formatNumber(totals[hover])}</strong> {measureLabel.toLowerCase()}
              </div>
              {diseases
                .filter((name) => values[hover][name])
                .map((name) => (
                  <div key={name} className="tooltip-row">
                    <span className="line-key" style={{ background: seriesColor(allDiseases, name) }} />
                    <strong>{formatNumber(values[hover][name])}</strong> {name}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
