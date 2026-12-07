import DataObjectRounded from '@mui/icons-material/DataObjectRounded'
import DownloadRounded from '@mui/icons-material/DownloadRounded'
import FilterAltOffRounded from '@mui/icons-material/FilterAltOffRounded'
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Grid from '@mui/material/Grid'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Pagination from '@mui/material/Pagination'
import Paper from '@mui/material/Paper'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router'

import { formatDate, formatNumber } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { PRIMARY } from '../../shared/palette.ts'
import { DateField, Empty, Loading, Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { LatestNews } from '../cms/LatestNews.tsx'
import {
  type DashboardFilters,
  LIST_FILTERS,
  exportUrl,
  filtersFrom,
  useEpiCurve,
  useEvents,
  useFilterOptions,
  useMapPoints,
  useSummary,
} from './api.ts'
import { EpiCurve } from './EpiCurve.tsx'
import { EventMap } from './EventMap.tsx'
import { MEASURES, type Measure } from './measures.ts'

const LOCATION_LABELS: Record<string, string> = {
  community: 'Community',
  farm: 'Farm',
  market: 'Market',
  slaughterhouse: 'Slaughterhouse',
  wildlife_habitat: 'Wildlife habitat',
}

function list(names: string[]): string {
  if (names.length <= 2) return names.join(' and ')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** The current filters in one sentence, under the dashboard title. */
function describe(filters: DashboardFilters): string {
  const diseases = filters.disease.length ? list(filters.disease) : 'all diseases'
  const places = filters.district.length
    ? list(filters.district)
    : filters.country.length
      ? list(filters.country)
      : 'every country in the region'
  let when = 'at any date'
  if (filters.date_from && filters.date_to) when = `from ${formatDate(filters.date_from)} to ${formatDate(filters.date_to)}`
  else if (filters.date_from) when = `since ${formatDate(filters.date_from)}`
  else if (filters.date_to) when = `up to ${formatDate(filters.date_to)}`
  const more = filters.host.length || filters.location_type.length || filters.source_type.length || filters.q
  return `Approved events for ${diseases} in ${places}, ${when}${more ? ', with further filters' : ''}.`
}

/** FR-11 to FR-14: the public dashboard of approved events. */
export function DashboardPage() {
  const [params, setParams] = useSearchParams()
  const filters = filtersFrom(params)
  const [measure, setMeasure] = useState<Measure>('confirmed')
  const [interval, setCurveInterval] = useState('week')
  const { data: options } = useFilterOptions()
  const { data: summary } = useSummary(filters)
  const { data: curve } = useEpiCurve(filters, interval)
  const { data: points } = useMapPoints(filters)
  const allDiseases = options?.diseases ?? []

  function update(changes: Partial<DashboardFilters>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      next.delete(key)
      if (Array.isArray(value)) value.forEach((v) => next.append(key, v))
      else if (value) next.set(key, value)
    }
    next.delete('page')
    setParams(next, { replace: true })
  }

  const active = LIST_FILTERS.some((name) => filters[name].length) || filters.date_from || filters.date_to || filters.q
  const districtOptions = Object.entries(options?.districts ?? {})
    .filter(([country]) => filters.country.length === 0 || filters.country.includes(country))
    .flatMap(([country, names]) => names.map((name) => ({ value: name, label: `${name} (${country})` })))

  return (
    <Box className="dashboard">
      <Box className="on-band" sx={{ bgcolor: COLORS.band, color: COLORS.bandText, pt: { xs: 3, md: 5 }, pb: { xs: 9, md: 10 } }}>
        <Container maxWidth="xl">
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'flex-start' } }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="h1" sx={{ color: COLORS.bandStrong, fontSize: { xs: '1.75rem', md: '2.25rem' } }}>
                Zoonotic disease events in South Asia
              </Typography>
              <Typography sx={{ mt: 1, color: COLORS.bandMuted, fontSize: '1rem', maxWidth: '70ch' }}>
                {describe(filters)}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              <Button
                href={exportUrl(filters, 'csv')}
                download
                variant="contained"
                color="secondary"
                startIcon={<DownloadRounded />}
              >
                Download CSV
              </Button>
              <Button
                href={exportUrl(filters, 'json')}
                download
                variant="outlined"
                startIcon={<DataObjectRounded />}
                sx={{ color: COLORS.bandText, borderColor: COLORS.bandLine, '&:hover': { borderColor: COLORS.bandStrong, bgcolor: COLORS.bandHover } }}
              >
                JSON
              </Button>
            </Stack>
          </Stack>

          <Box
            sx={{
              mt: { xs: 3, md: 4.5 },
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(5, 1fr)' },
              rowGap: { xs: 2, md: 2.5 },
              columnGap: 2,
            }}
          >
            <Figure label="Events" value={summary?.totals.events} />
            <Figure label="Confirmed cases" value={summary?.totals.confirmed} />
            <Figure label="Suspected cases" value={summary?.totals.suspected} />
            <Figure label="Deaths" value={summary?.totals.deaths} />
            <Figure label="Countries" value={summary?.totals.countries} />
          </Box>
        </Container>
      </Box>

      <Container maxWidth="xl" sx={{ mt: { xs: -6, md: -6 }, pb: 6 }}>
        <Paper
          role="group"
          aria-label="Filters"
          sx={{
            p: 2,
            mb: 3,
            border: `1px solid ${COLORS.line}`,
            boxShadow: `0 12px 32px -18px ${COLORS.shadow}`,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1.5,
            alignItems: 'center',
            // Two to a row on phones, natural widths from tablets up.
            '& > .MuiFormControl-root': {
              flex: { xs: '1 1 140px', md: '0 0 auto' },
              minWidth: { xs: 0, md: 168 },
              maxWidth: { xs: 'none', md: 260 },
            },
            '& > .MuiTextField-root': { width: { xs: 'auto', md: 160 } },
          }}
        >
          <MultiSelect
            label="Diseases"
            options={allDiseases.map((d) => ({ value: d, label: d }))}
            selected={filters.disease}
            onChange={(disease) => update({ disease })}
          />
          <MultiSelect
            label="Hosts"
            options={(options?.hosts ?? []).map((h) => ({ value: h, label: h }))}
            selected={filters.host}
            onChange={(host) => update({ host })}
          />
          <MultiSelect
            label="Countries"
            options={(options?.countries ?? []).map((c) => ({ value: c, label: c }))}
            selected={filters.country}
            onChange={(country) => update({ country, district: [] })}
          />
          <MultiSelect
            label="Districts"
            options={districtOptions}
            selected={filters.district}
            onChange={(district) => update({ district })}
          />
          <MultiSelect
            label="Location types"
            options={(options?.location_types ?? []).map((o) => ({ value: o.value, label: o.label }))}
            selected={filters.location_type}
            onChange={(location_type) => update({ location_type })}
          />
          <MultiSelect
            label="Source types"
            options={(options?.source_types ?? []).map((s) => ({ value: s, label: s }))}
            selected={filters.source_type}
            onChange={(source_type) => update({ source_type })}
          />
          <DateField label="From" value={filters.date_from} onChange={(date_from) => update({ date_from })} />
          <DateField label="To" value={filters.date_to} onChange={(date_to) => update({ date_to })} />
          {active && (
            <Button
              startIcon={<FilterAltOffRounded />}
              onClick={() => setParams(new URLSearchParams(), { replace: true })}
            >
              Clear filters
            </Button>
          )}
        </Paper>

        <LatestNews />

        <Stack spacing={3}>
          <Panel
            title="Epidemic curve"
            actions={
              <Stack
                direction="row"
                sx={{
                  flexWrap: 'wrap',
                  gap: 1,
                  maxWidth: '100%',
                  '& .MuiToggleButtonGroup-root': { maxWidth: '100%', overflowX: 'auto' },
                  '& .MuiToggleButton-root': { whiteSpace: 'nowrap' },
                }}
              >
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={measure}
                  onChange={(_, value: Measure | null) => value && setMeasure(value)}
                  aria-label="Measure"
                >
                  {MEASURES.map((m) => (
                    <ToggleButton key={m.id} value={m.id} sx={{ px: 1.5 }}>
                      {m.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={interval}
                  onChange={(_, value: string | null) => value && setCurveInterval(value)}
                  aria-label="Interval"
                >
                  <ToggleButton value="day">Day</ToggleButton>
                  <ToggleButton value="week">Week</ToggleButton>
                  <ToggleButton value="month">Month</ToggleButton>
                </ToggleButtonGroup>
              </Stack>
            }
          >
            {curve ? <EpiCurve curve={curve} measure={measure} allDiseases={allDiseases} /> : <Loading />}
            {summary && summary.undated > 0 && (
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                {summary.undated} events without a date are not in the curve.
              </Typography>
            )}
          </Panel>

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Panel title="Map" sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <EventMap points={points ?? []} />
              </Panel>
            </Grid>
            <Grid size={{ xs: 12, lg: 5 }}>
              <Panel title="By place" sx={{ height: '100%' }}>
                <Breakdown
                  rows={(summary?.by_country ?? []).map((r) => ({ key: r.country ?? '', label: r.country ?? '', ...r }))}
                  onPick={(country) => update({ country: [country], district: [] })}
                />
                <Typography variant="h3" sx={{ mt: 3, mb: 1 }}>
                  Districts
                </Typography>
                <Breakdown
                  rows={(summary?.by_district ?? []).slice(0, 15).map((r) => ({
                    key: `${r.country}/${r.district}`,
                    label: `${r.district}, ${r.country}`,
                    ...r,
                  }))}
                  onPick={(key) => update({ district: [key.split('/')[1]] })}
                />
              </Panel>
            </Grid>
          </Grid>

          <EventList filters={filters} />
        </Stack>
      </Container>
    </Box>
  )
}

/** One headline figure on the band. */
function Figure({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Box
      className="tile"
      sx={{
        pl: { xs: 0, md: 3 },
        borderLeft: { md: `1px solid ${COLORS.bandLine}` },
        '&:first-of-type': { pl: 0, borderLeft: 'none' },
      }}
    >
      <Typography
        className="tile-value"
        component="div"
        sx={{
          color: COLORS.bandStrong,
          fontSize: { xs: '2rem', md: '2.75rem' },
          fontWeight: 700,
          lineHeight: 1.05,
          letterSpacing: '-0.025em',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value === undefined ? <Skeleton variant="text" width={72} sx={{ bgcolor: COLORS.bandHover }} /> : formatNumber(value)}
      </Typography>
      <Typography className="tile-label" sx={{ color: COLORS.bandMuted, fontSize: '0.875rem', mt: 0.5 }}>
        {label}
      </Typography>
    </Box>
  )
}

function Breakdown({
  rows,
  onPick,
}: {
  rows: { key: string; label: string; events: number; confirmed: number; deaths: number }[]
  onPick: (key: string) => void
}) {
  if (rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        No events.
      </Typography>
    )
  }
  const max = Math.max(...rows.map((r) => r.events))
  return (
    <Table size="small" className="breakdown" sx={{ '& td, & th': { px: 1 }, '& tr:last-child td': { borderBottom: 0 } }}>
      <TableHead>
        <TableRow>
          <TableCell sx={{ bgcolor: 'transparent !important' }} />
          <TableCell align="right" sx={{ bgcolor: 'transparent !important' }}>
            Events
          </TableCell>
          <TableCell align="right" sx={{ bgcolor: 'transparent !important' }}>
            Cases
          </TableCell>
          <TableCell align="right" sx={{ bgcolor: 'transparent !important' }}>
            Deaths
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key} hover>
            <TableCell sx={{ width: '55%' }}>
              <Link
                component="button"
                type="button"
                onClick={() => onPick(row.key)}
                sx={{ fontWeight: 600, textAlign: 'left', fontSize: '0.875rem' }}
              >
                {row.label}
              </Link>
              <Box sx={{ mt: 0.5, height: 4, borderRadius: 2, bgcolor: COLORS.sunken, overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${(row.events / max) * 100}%`, bgcolor: PRIMARY, borderRadius: 2 }} />
              </Box>
            </TableCell>
            <TableCell align="right">{formatNumber(row.events)}</TableCell>
            <TableCell align="right">{formatNumber(row.confirmed)}</TableCell>
            <TableCell align="right" sx={{ color: row.deaths ? COLORS.red : undefined, fontWeight: row.deaths ? 600 : 400 }}>
              {formatNumber(row.deaths)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function EventList({ filters }: { filters: DashboardFilters }) {
  const [page, setPage] = useState(1)
  const [ordering, setOrdering] = useState('date')
  const [open, setOpen] = useState<number | null>(null)
  const { data, isFetching } = useEvents(filters, page, ordering)
  const pages = data ? Math.max(1, Math.ceil(data.count / 50)) : 1

  return (
    <Panel
      title={
        <>
          Events{' '}
          {data && (
            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>
              {formatNumber(data.count)}
            </Box>
          )}
        </>
      }
      actions={
        <TextField select label="Sort by" value={ordering} onChange={(e) => setOrdering(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="date">Newest event date</MenuItem>
          <MenuItem value="cases">Most cases</MenuItem>
          <MenuItem value="deaths">Most deaths</MenuItem>
          <MenuItem value="updated">Recently updated</MenuItem>
        </TextField>
      }
      sx={{ p: { xs: 0, md: 0 }, '& > .MuiStack-root': { px: 2.5, pt: 2.5 } }}
    >
      {!data && <Box sx={{ px: 2.5, pb: 2 }}><Loading /></Box>}
      {data && data.results.length === 0 && (
        <Box sx={{ px: 2.5, pb: 2.5 }}>
          <Empty>No approved events match these filters. Clear a filter or widen the dates.</Empty>
        </Box>
      )}
      {data && data.results.length > 0 && (
        <TableContainer sx={{ position: 'relative' }}>
          {isFetching && <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2 }} />}
          <Table className="data" sx={{ opacity: isFetching ? 0.6 : 1, transition: 'opacity 120ms' }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 40 }} />
                <TableCell>Event</TableCell>
                <TableCell>Date</TableCell>
                <TableCell>Host</TableCell>
                <TableCell align="right">Cases</TableCell>
                <TableCell align="right">Deaths</TableCell>
                <TableCell>Source</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.results.map((event) => {
                const expanded = open === event.id
                return (
                  <Fragment key={event.id}>
                    <TableRow
                      hover
                      className="clickable"
                      onClick={() => setOpen(expanded ? null : event.id)}
                      aria-expanded={expanded}
                      sx={{ cursor: 'pointer', '& > td': expanded ? { borderBottom: 0 } : undefined }}
                    >
                      <TableCell sx={{ pr: 0 }}>
                        <KeyboardArrowDownRounded
                          sx={{
                            color: 'text.secondary',
                            transition: 'transform 150ms',
                            transform: expanded ? 'rotate(180deg)' : 'none',
                            display: 'block',
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 650 }}>
                          {event.disease}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {event.place}
                          {event.location_type && `, ${(LOCATION_LABELS[event.location_type] ?? event.location_type).toLowerCase()}`}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(event.reference_date)}</TableCell>
                      <TableCell>{event.host || '—'}</TableCell>
                      <TableCell align="right">
                        {formatNumber(event.confirmed_case_count)}
                        {event.suspected_case_count ? (
                          <Typography variant="caption" color="text.secondary" component="div">
                            +{formatNumber(event.suspected_case_count)} suspected
                          </Typography>
                        ) : null}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ color: event.fatality_count ? COLORS.red : undefined, fontWeight: event.fatality_count ? 650 : 400 }}
                      >
                        {formatNumber(event.fatality_count)}
                      </TableCell>
                      <TableCell>
                        {event.source_url ? (
                          <Link
                            href={event.source_url}
                            target="_blank"
                            rel="noreferrer noopener"
                            onClick={(e) => e.stopPropagation()}
                            sx={{ fontWeight: 600 }}
                          >
                            {event.source_name}
                          </Link>
                        ) : (
                          '—'
                        )}
                        {event.corroborating_sources_count > 0 && (
                          <Typography variant="caption" color="text.secondary" component="div">
                            +{event.corroborating_sources_count} more sources
                          </Typography>
                        )}
                      </TableCell>
                    </TableRow>
                    {expanded && (
                      <TableRow className="detail-row">
                        <TableCell />
                        <TableCell colSpan={6} sx={{ pt: 0, pb: 2.5 }}>
                          <Box sx={{ borderLeft: `3px solid ${COLORS.accentEdge}`, pl: 2, maxWidth: '80ch' }}>
                            <Typography variant="body1">{event.summary}</Typography>
                            {event.response_action && (
                              <Typography variant="body2" sx={{ mt: 1 }}>
                                <strong>Response:</strong> {event.response_action}
                                {event.responding_authority && ` (${event.responding_authority})`}
                              </Typography>
                            )}
                            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                              Reported {formatDate(event.publication_date)} by a {event.source_type || 'web'} source, in
                              language {event.source_language || 'unknown'}.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {data && pages > 1 && (
        <Stack sx={{ alignItems: 'center', py: 2 }}>
          <Pagination count={pages} page={page} onChange={(_, value) => setPage(value)} color="primary" shape="rounded" />
        </Stack>
      )}
    </Panel>
  )
}
