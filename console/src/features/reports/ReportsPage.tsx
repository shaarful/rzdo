import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'

import { api, send } from '../../api/client.ts'
import type { components } from '../../api/schema'
import { formatDate, formatDateTime } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { hasRole, useMe } from '../auth/useMe.ts'
import { useFilterOptions } from '../dashboard/api.ts'

type Report = components['schemas']['Report']
type Page = components['schemas']['PaginatedReportList']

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
    queryFn: () => api<Page>(`/reports/?page=${page}`),
  })

  return (
    <section>
      <h1>Situation reports</h1>
      {hasRole(me, 'Moderator') && <GenerateForm />}
      {isPending && <p className="muted">Loading…</p>}
      {data && data.results.length === 0 && <p className="empty">No situation reports yet.</p>}
      {data && data.results.length > 0 && (
        <table className="data">
          <thead>
            <tr>
              <th>Report</th>
              <th>Period</th>
              <th>Generated</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.results.map((report) => (
              <ReportRow key={report.id} report={report} />
            ))}
          </tbody>
        </table>
      )}
      {data && (data.next || data.previous) && (
        <div className="pager">
          <button type="button" disabled={!data.previous} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button type="button" disabled={!data.next} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  )
}

function ReportRow({ report }: { report: Report }) {
  return (
    <tr>
      <td>
        <strong>{report.title}</strong>
        <div className="muted small">
          {report.diseases?.length ? report.diseases.join(', ') : 'All diseases'} ·{' '}
          {report.countries?.length ? report.countries.join(', ') : 'All countries'}
          {report.scheduled && ' · scheduled'}
        </div>
      </td>
      <td>
        {formatDate(report.period_start)} to {formatDate(report.period_end)}
      </td>
      <td>{formatDateTime(report.generated_at)}</td>
      <td>
        {report.download_url ? (
          <>
            <a className="button secondary" href={`${report.download_url}?inline=1`} target="_blank" rel="noreferrer">
              Open
            </a>{' '}
            <a className="button" href={report.download_url}>
              Download PDF
            </a>
          </>
        ) : (
          <span className={report.status === 'failed' ? 'error' : 'muted'} title={report.error}>
            {report.status === 'failed' ? 'Failed' : 'Generating…'}
          </span>
        )}
      </td>
    </tr>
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
    <form className="panel filters" onSubmit={submit}>
      <strong>New report</strong>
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
      <label className="inline">
        From <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
      </label>
      <label className="inline">
        To <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
      </label>
      <button type="submit" className="button" disabled={generate.isPending}>
        {generate.isPending ? 'Generating…' : 'Generate PDF'}
      </button>
      {generate.error && <span className="error">{generate.error.message}</span>}
    </form>
  )
}
