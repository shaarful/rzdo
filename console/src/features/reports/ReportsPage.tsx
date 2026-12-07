import DownloadRounded from '@mui/icons-material/DownloadRounded'
import PictureAsPdfOutlined from '@mui/icons-material/PictureAsPdfOutlined'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Pagination from '@mui/material/Pagination'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'

import { api, send } from '../../api/client.ts'
import type { components } from '../../api/schema'
import { formatDate, formatDateTime } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { DateField, Empty, Loading, Page, PageHeader, Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { hasRole, useMe } from '../auth/useMe.ts'
import { useFilterOptions } from '../dashboard/api.ts'

type Report = components['schemas']['Report']
type ReportPage = components['schemas']['PaginatedReportList']

/** The API's page size (REST_FRAMEWORK PAGE_SIZE). */
const PAGE_SIZE = 50

function isoDaysAgo(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

/** FR-15: situation reports, downloadable by everyone; moderators can generate one now. */
export function ReportsPage() {
  const { data: me } = useMe()
  const [page, setPage] = useState(1)
  const { data, isPending } = useQuery({
    queryKey: ['reports', page],
    queryFn: () => api<ReportPage>(`/reports/?page=${page}`),
  })
  const pages = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1

  return (
    <Page>
      <PageHeader
        title="Situation reports"
        subtitle="PDF summaries of approved events for a period: figures, the epidemic curve and the events behind them."
      />
      <Stack spacing={3}>
        {hasRole(me, 'Moderator') && <GenerateForm />}
        {isPending && <Loading />}
        {data && data.results.length === 0 && <Empty>No situation reports yet.</Empty>}
        {data && data.results.length > 0 && (
          <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
            <Box sx={{ overflowX: 'auto' }}>
              <Table className="data">
                <TableHead>
                  <TableRow>
                    <TableCell>Report</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Generated</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.results.map((report) => (
                    <ReportRow key={report.id} report={report} />
                  ))}
                </TableBody>
              </Table>
            </Box>
            {(data.next || data.previous) && (
              <Stack sx={{ alignItems: 'center', p: 2, borderTop: `1px solid ${COLORS.line}` }}>
                <Pagination
                  count={pages}
                  page={page}
                  onChange={(_, value) => setPage(value)}
                  color="primary"
                  shape="rounded"
                />
              </Stack>
            )}
          </Paper>
        )}
      </Stack>
    </Page>
  )
}

function ReportRow({ report }: { report: Report }) {
  return (
    <TableRow hover>
      <TableCell>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
          <PictureAsPdfOutlined sx={{ color: COLORS.red, mt: 0.25 }} />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 650 }}>
              {report.title}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {report.diseases?.length ? report.diseases.join(', ') : 'All diseases'};{' '}
              {report.countries?.length ? report.countries.join(', ') : 'all countries'}
            </Typography>
            {report.scheduled && <Chip size="small" label="Scheduled" sx={{ ml: 1, height: 18, fontSize: '0.6875rem' }} />}
          </Box>
        </Stack>
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        {formatDate(report.period_start)} to {formatDate(report.period_end)}
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateTime(report.generated_at)}</TableCell>
      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
        {report.download_url ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            <Button
              size="small"
              href={`${report.download_url}?inline=1`}
              target="_blank"
              rel="noreferrer"
              startIcon={<VisibilityOutlined />}
            >
              Open
            </Button>
            <Button size="small" variant="contained" href={report.download_url} startIcon={<DownloadRounded />}>
              Download PDF
            </Button>
          </Stack>
        ) : report.status === 'failed' ? (
          <Tooltip title={report.error ?? ''}>
            <Chip size="small" label="Failed" sx={{ bgcolor: COLORS.redSoft, color: COLORS.redInk }} />
          </Tooltip>
        ) : (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', color: 'text.secondary' }}>
            <CircularProgress size={14} />
            <Typography variant="body2">Generating…</Typography>
          </Stack>
        )}
      </TableCell>
    </TableRow>
  )
}

function GenerateForm() {
  const client = useQueryClient()
  const { data: options } = useFilterOptions()
  const [diseases, setDiseases] = useState<string[]>([])
  const [countries, setCountries] = useState<string[]>([])
  const [start, setStart] = useState(isoDaysAgo(30))
  const [end, setEnd] = useState(isoDaysAgo(1))
  const generate = useMutation({
    mutationFn: () =>
      send<Report>('POST', '/reports/', { diseases, countries, period_start: start, period_end: end }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reports'] }),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    generate.mutate()
  }

  return (
    <Panel component="form" onSubmit={submit} title="New report" sx={{ bgcolor: COLORS.surfaceAlt }}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
        <MultiSelect
          label="Diseases"
          options={(options?.diseases ?? []).map((d) => ({ value: d, label: d }))}
          selected={diseases}
          onChange={setDiseases}
        />
        <MultiSelect
          label="Countries"
          options={(options?.countries ?? []).map((c) => ({ value: c, label: c }))}
          selected={countries}
          onChange={setCountries}
        />
        <DateField label="From" value={start} onChange={setStart} required />
        <DateField label="To" value={end} onChange={setEnd} required />
        <Button
          type="submit"
          variant="contained"
          disabled={generate.isPending}
          startIcon={generate.isPending ? <CircularProgress size={16} color="inherit" /> : <PictureAsPdfOutlined />}
        >
          {generate.isPending ? 'Generating…' : 'Generate PDF'}
        </Button>
      </Stack>
      {generate.error && (
        <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
          {generate.error.message}
        </Typography>
      )}
    </Panel>
  )
}
