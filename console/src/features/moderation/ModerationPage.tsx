import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded'
import SearchRounded from '@mui/icons-material/SearchRounded'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Pagination from '@mui/material/Pagination'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Tab from '@mui/material/Tab'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { type FormEvent, useState } from 'react'
import { Link as RouterLink, useSearchParams } from 'react-router'

import { formatDate, formatNumber, timeAgo } from '../../shared/format.ts'
import { DateField, Empty, ErrorMessage, Loading, Page, PageHeader } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { type QueueFilters, type Tab as QueueTab, filtersFrom, useDiseaseNames, useModerationSummary, useQueue } from './api.ts'
import { FlagChip, StatusChip } from './chips.tsx'
import { FLAG_LABELS } from './labels.ts'

const TABS: { id: QueueTab; label: string; count?: 'pending' | 'escalated' | 'flagged' }[] = [
  { id: 'pending', label: 'Pending', count: 'pending' },
  { id: 'escalated', label: 'Escalated', count: 'escalated' },
  { id: 'flagged', label: 'Flagged', count: 'flagged' },
  { id: 'all', label: 'All' },
]

const ORDERINGS = [
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['date', 'Event date'],
  ['disease', 'Disease'],
  ['country', 'Place'],
  ['cases', 'Most cases'],
] as const

function TabCount({ value, active }: { value: number; active: boolean }) {
  return (
    <Box
      component="span"
      className="count"
      sx={{
        ml: 1,
        px: 0.875,
        minWidth: 22,
        height: 20,
        borderRadius: 10,
        fontSize: '0.75rem',
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: active ? COLORS.primary : COLORS.sunken,
        color: active ? 'primary.contrastText' : COLORS.muted,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {value}
    </Box>
  )
}

/** FR-16: every event record, and the queue of flagged events for review. */
export function ModerationPage() {
  const [params, setParams] = useSearchParams()
  const filters = filtersFrom(params)
  const { data: summary } = useModerationSummary()
  const { data: diseases } = useDiseaseNames()
  const { data: page, isPending, error, isFetching } = useQueue(filters)
  const [search, setSearch] = useState(filters.q ?? '')

  function update(changes: Partial<Record<keyof QueueFilters, string | number | undefined>>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    if (!('page' in changes)) next.delete('page')
    setParams(next)
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    update({ q: search.trim() })
  }

  const pageSize = 50
  const pages = page ? Math.max(1, Math.ceil(page.count / pageSize)) : 1
  const reviewSuffix = params.toString() ? `?${params.toString()}` : ''

  return (
    <Page>
      <PageHeader
        title="Moderation"
        subtitle="Check each event against its article, correct what the extraction got wrong, then approve, reject or escalate it."
      />
      {summary && summary.duplicates > 0 && (
        <Alert severity="warning" icon={<ContentCopyRounded fontSize="small" />} sx={{ mb: 2 }}>
          {summary.duplicates} possible duplicates are waiting. They are marked Possible duplicate in the Flagged tab.
        </Alert>
      )}

      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Box component="nav" aria-label="Queue" sx={{ px: 1.5, borderBottom: `1px solid ${COLORS.line}` }}>
          <Tabs value={filters.tab} onChange={(_, tab: QueueTab) => update({ tab })} variant="scrollable">
            {TABS.map((tab) => (
              <Tab
                key={tab.id}
                value={tab.id}
                label={
                  <span>
                    {tab.label}
                    {tab.count && summary && <TabCount value={summary[tab.count]} active={filters.tab === tab.id} />}
                  </span>
                }
              />
            ))}
          </Tabs>
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', p: 2, bgcolor: COLORS.surfaceAlt }}>
          <Box component="form" onSubmit={submitSearch} sx={{ flex: '1 1 260px', maxWidth: 380 }}>
            <TextField
              type="search"
              fullWidth
              placeholder="Search disease, place or summary"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              slotProps={{
                htmlInput: { 'aria-label': 'Search' },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Box>
          <TextField
            select
            label="Disease"
            value={filters.disease ?? ''}
            onChange={(e) => update({ disease: e.target.value })}
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">All diseases</MenuItem>
            {diseases?.map((name) => (
              <MenuItem key={name} value={name}>
                {name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Flag"
            value={filters.flag ?? ''}
            onChange={(e) => update({ flag: e.target.value })}
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">Any flag</MenuItem>
            {Object.entries(FLAG_LABELS).map(([id, label]) => (
              <MenuItem key={id} value={id}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Country"
            value={filters.country ?? ''}
            onChange={(e) => update({ country: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            placeholder="Any"
            sx={{ width: 140 }}
          />
          <DateField label="From" value={filters.date_from ?? ''} onChange={(date_from) => update({ date_from })} />
          <DateField label="To" value={filters.date_to ?? ''} onChange={(date_to) => update({ date_to })} />
          <TextField
            select
            label="Sort by"
            value={filters.ordering}
            onChange={(e) => update({ ordering: e.target.value })}
            sx={{ minWidth: 150 }}
          >
            {ORDERINGS.map(([id, label]) => (
              <MenuItem key={id} value={id}>
                {label}
              </MenuItem>
            ))}
          </TextField>
        </Box>

        {error && (
          <Box sx={{ px: 2 }}>
            <ErrorMessage>Could not load the queue: {error.message}</ErrorMessage>
          </Box>
        )}
        {isPending && (
          <Box sx={{ px: 2 }}>
            <Loading />
          </Box>
        )}
        {page && page.results.length === 0 && (
          <Box sx={{ p: 2 }}>
            <Empty
              action={
                filters.tab !== 'all' && (
                  <Button variant="outlined" onClick={() => update({ tab: 'all' })}>
                    Show all events
                  </Button>
                )
              }
            >
              Nothing here. The queue is clear.
            </Empty>
          </Box>
        )}
        {page && page.results.length > 0 && (
          <TableContainer sx={{ position: 'relative', borderTop: `1px solid ${COLORS.line}` }}>
            {isFetching && <LinearProgress sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2 }} />}
            <Table className="data" sx={{ opacity: isFetching ? 0.6 : 1 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Event</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Cases</TableCell>
                  <TableCell align="right">Deaths</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Flags</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {page.results.map((event) => (
                  <TableRow key={event.id} hover>
                    <TableCell>
                      <Link
                        component={RouterLink}
                        to={`/moderation/events/${event.id}${reviewSuffix}`}
                        className="event-link"
                        sx={{ fontWeight: 650 }}
                      >
                        {event.disease || <em>{event.disease_as_extracted || 'Unknown disease'}</em>}
                      </Link>
                      <Typography variant="caption" color="text.secondary" component="div">
                        {event.place || 'Unknown place'}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(event.reference_date)}</TableCell>
                    <TableCell align="right">
                      {formatNumber(event.confirmed_case_count)}
                      {event.suspected_case_count ? (
                        <Typography variant="caption" color="text.secondary" component="div">
                          +{formatNumber(event.suspected_case_count)} suspected
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell align="right">{formatNumber(event.fatality_count)}</TableCell>
                    <TableCell>
                      {event.source_name ?? '—'}
                      {event.source_count > 1 && (
                        <Typography variant="caption" color="text.secondary" component="span">
                          {' '}
                          +{event.source_count - 1}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.secondary" component="div">
                        {timeAgo(event.created_at)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                        {event.flags.map((flag) => (
                          <FlagChip key={flag} flag={flag} />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <StatusChip status={event.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {page && pages > 1 && (
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', p: 2, borderTop: `1px solid ${COLORS.line}` }}>
            <Typography variant="body2" color="text.secondary">
              {formatNumber(page.count)} events
            </Typography>
            <Pagination
              count={pages}
              page={filters.page ?? 1}
              onChange={(_, value) => update({ page: value })}
              color="primary"
              shape="rounded"
            />
          </Stack>
        )}
      </Paper>
    </Page>
  )
}
