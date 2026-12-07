import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { useEffect, useMemo, useRef, useState } from 'react'

import { formatDate, formatNumber } from '../../shared/format.ts'
import { seriesColor } from '../../shared/palette.ts'
import { Empty } from '../../shared/ui.tsx'
import { COLORS, tint } from '../../theme.ts'
import type { EpiCurve as Curve } from './api.ts'
import { MEASURES, type Measure } from './measures.ts'

const HEIGHT = 280

const chartStyles = {
  position: 'relative',
  '& .grid': { stroke: COLORS.chartGrid },
  '& .baseline': { stroke: COLORS.chartBaseline },
  '& .axis-label': { fill: COLORS.muted, fontSize: 12, fontVariantNumeric: 'tabular-nums' },
  '& .bar path': { transition: 'opacity 120ms' },
  '& svg:hover .bar:not(.hovered) path': { opacity: 0.45 },
  '& .bar rect:focus-visible': { outline: 'none', fill: tint(COLORS.primary, 8) },
} as const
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
  if (curve.periods.length === 0) return <Empty>No dated events match these filters.</Empty>

  const innerWidth = width - MARGIN.left - MARGIN.right
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const max = niceMax(Math.max(...totals))
  const slot = innerWidth / curve.periods.length
  const barWidth = Math.max(2, Math.min(56, slot * 0.62, slot - 2))
  const y = (v: number) => innerHeight - (v / max) * innerHeight
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const labelEvery = Math.ceil(curve.periods.length / Math.max(1, Math.floor(innerWidth / 70)))
  const measureLabel = MEASURES.find((m) => m.id === measure)!.label

  return (
    <Box className="chart" ref={box} sx={chartStyles}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1.5, flexWrap: 'wrap' }}>
        {diseases.length > 1 && (
          <Box
            component="ul"
            aria-label="Diseases"
            sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, rowGap: 0.75, listStyle: 'none', m: 0, p: 0, flex: 1 }}
          >
            {diseases.map((name) => (
              <Box component="li" key={name} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem' }}>
                <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: seriesColor(allDiseases, name) }} />
                {name || 'Unknown'}
              </Box>
            ))}
          </Box>
        )}
        <Button size="small" onClick={() => setAsTable(!asTable)} sx={{ ml: 'auto' }}>
          {asTable ? 'Show chart' : 'Show as table'}
        </Button>
      </Box>

      {asTable ? (
        <TableContainer sx={{ maxHeight: 420, border: `1px solid ${COLORS.line}`, borderRadius: 2 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>{curve.interval === 'month' ? 'Month' : curve.interval === 'day' ? 'Day' : 'Week of'}</TableCell>
                {diseases.map((name) => (
                  <TableCell key={name} align="right">
                    {name}
                  </TableCell>
                ))}
                <TableCell align="right">Total</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {curve.periods.map((period, i) => (
                <TableRow key={period} hover>
                  <TableCell>{formatDate(period)}</TableCell>
                  {diseases.map((name) => (
                    <TableCell key={name} align="right">
                      {formatNumber(values[i][name] ?? 0)}
                    </TableCell>
                  ))}
                  <TableCell align="right" sx={{ fontWeight: 650 }}>
                    {formatNumber(totals[i])}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Box sx={{ position: 'relative' }}>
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
                          style={{ fill: seriesColor(allDiseases, s.name) }}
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
            <Paper
              className="tooltip"
              elevation={8}
              sx={{
                position: 'absolute',
                pointerEvents: 'none',
                left: Math.min(width - 210, MARGIN.left + hover * slot + slot / 2 + 12),
                top: MARGIN.top,
                minWidth: 180,
                px: 1.5,
                py: 1.25,
                borderRadius: 2,
                bgcolor: COLORS.tooltip,
                color: COLORS.tooltipText,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Typography variant="caption" sx={{ color: COLORS.bandMuted, display: 'block' }}>
                {curve.interval === 'week' ? 'Week of ' : ''}
                {formatDate(curve.periods[hover])}
              </Typography>
              <Typography variant="body2" sx={{ mb: 0.5 }}>
                <strong>{formatNumber(totals[hover])}</strong> {measureLabel.toLowerCase()}
              </Typography>
              {diseases
                .filter((name) => values[hover][name])
                .map((name) => (
                  <Box key={name} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem' }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '2px', bgcolor: seriesColor(allDiseases, name) }} />
                    <strong>{formatNumber(values[hover][name])}</strong> {name}
                  </Box>
                ))}
            </Paper>
          )}
        </Box>
      )}
    </Box>
  )
}
