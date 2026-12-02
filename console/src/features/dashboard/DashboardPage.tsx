import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router'

import { formatDate, formatNumber } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { PRIMARY } from '../../shared/palette.ts'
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
    <section className="dashboard">
      <div className="page-head">
        <h1>Zoonotic disease events in South Asia</h1>
        <span className="spacer" />
        <a className="button secondary" href={exportUrl(filters, 'csv')} download>
          Download CSV
        </a>
        <a className="button secondary" href={exportUrl(filters, 'json')} download>
          JSON
        </a>
      </div>
      <LatestNews />

      <div className="filters" role="group" aria-label="Filters">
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
        <label className="inline">
          From
          <input type="date" value={filters.date_from} onChange={(e) => update({ date_from: e.target.value })} />
        </label>
        <label className="inline">
          To
          <input type="date" value={filters.date_to} onChange={(e) => update({ date_to: e.target.value })} />
        </label>
        {active && (
          <button type="button" className="link-button" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
            Clear filters
          </button>
        )}
      </div>

      <div className="tiles">
        <Tile label="Events" value={summary?.totals.events} />
        <Tile label="Confirmed cases" value={summary?.totals.confirmed} />
        <Tile label="Suspected cases" value={summary?.totals.suspected} />
        <Tile label="Deaths" value={summary?.totals.deaths} />
        <Tile label="Countries" value={summary?.totals.countries} />
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Epidemic curve</h2>
          <span className="spacer" />
          <select value={measure} onChange={(e) => setMeasure(e.target.value as Measure)} aria-label="Measure">
            {MEASURES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <select value={interval} onChange={(e) => setCurveInterval(e.target.value)} aria-label="Interval">
            <option value="day">By day</option>
            <option value="week">By week</option>
            <option value="month">By month</option>
          </select>
        </div>
        {curve ? <EpiCurve curve={curve} measure={measure} allDiseases={allDiseases} /> : <p className="muted">Loading…</p>}
        {summary && summary.undated > 0 && (
          <p className="muted small">{summary.undated} events without a date are not in the curve.</p>
        )}
      </div>

      <div className="dashboard-grid">
        <div className="panel">
          <h2>Map</h2>
          <EventMap points={points ?? []} />
        </div>
        <div className="panel">
          <h2>By place</h2>
          <Breakdown
            rows={(summary?.by_country ?? []).map((r) => ({ key: r.country ?? '', label: r.country ?? '', ...r }))}
            onPick={(country) => update({ country: [country], district: [] })}
          />
          <h3>Districts</h3>
          <Breakdown
            rows={(summary?.by_district ?? []).slice(0, 15).map((r) => ({
              key: `${r.country}/${r.district}`,
              label: `${r.district}, ${r.country}`,
              ...r,
            }))}
            onPick={(key) => update({ district: [key.split('/')[1]] })}
          />
        </div>
      </div>

      <EventList filters={filters} />
    </section>
  )
}

function Tile({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="tile">
      <div className="tile-value">{value === undefined ? '…' : formatNumber(value)}</div>
      <div className="tile-label">{label}</div>
    </div>
  )
}

function Breakdown({
  rows,
  onPick,
}: {
  rows: { key: string; label: string; events: number; confirmed: number; deaths: number }[]
  onPick: (key: string) => void
}) {
  if (rows.length === 0) return <p className="muted small">No events.</p>
  const max = Math.max(...rows.map((r) => r.events))
  return (
    <table className="breakdown">
      <thead>
        <tr>
          <th />
          <th className="num">Events</th>
          <th className="num">Cases</th>
          <th className="num">Deaths</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td>
              <button type="button" className="link-button" onClick={() => onPick(row.key)}>
                {row.label}
              </button>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(row.events / max) * 100}%`, background: PRIMARY }} />
              </div>
            </td>
            <td className="num">{formatNumber(row.events)}</td>
            <td className="num">{formatNumber(row.confirmed)}</td>
            <td className="num">{formatNumber(row.deaths)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function EventList({ filters }: { filters: DashboardFilters }) {
  const [page, setPage] = useState(1)
  const [ordering, setOrdering] = useState('date')
  const [open, setOpen] = useState<number | null>(null)
  const { data, isFetching } = useEvents(filters, page, ordering)
  const pages = data ? Math.max(1, Math.ceil(data.count / 50)) : 1

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Events {data && <span className="muted">({formatNumber(data.count)})</span>}</h2>
        <span className="spacer" />
        <select value={ordering} onChange={(e) => setOrdering(e.target.value)} aria-label="Sort">
          <option value="date">Newest event date</option>
          <option value="cases">Most cases</option>
          <option value="deaths">Most deaths</option>
          <option value="updated">Recently updated</option>
        </select>
      </div>
      {data && data.results.length === 0 && <p className="empty">No approved events match these filters.</p>}
      {data && data.results.length > 0 && (
        <table className={isFetching ? 'data loading' : 'data'}>
          <thead>
            <tr>
              <th>Event</th>
              <th>Date</th>
              <th>Host</th>
              <th className="num">Cases</th>
              <th className="num">Deaths</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((event) => (
              <Fragment key={event.id}>
                <tr className="clickable" onClick={() => setOpen(open === event.id ? null : event.id)}>
                  <td>
                    <strong>{event.disease}</strong>
                    <div className="muted small">
                      {event.place}
                      {event.location_type && ` · ${LOCATION_LABELS[event.location_type] ?? event.location_type}`}
                    </div>
                  </td>
                  <td>{formatDate(event.reference_date)}</td>
                  <td>{event.host || '—'}</td>
                  <td className="num">
                    {formatNumber(event.confirmed_case_count)}
                    {event.suspected_case_count ? (
                      <div className="muted small">+{formatNumber(event.suspected_case_count)} suspected</div>
                    ) : null}
                  </td>
                  <td className="num">{formatNumber(event.fatality_count)}</td>
                  <td>
                    {event.source_url ? (
                      <a href={event.source_url} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}>
                        {event.source_name}
                      </a>
                    ) : (
                      '—'
                    )}
                    {event.corroborating_sources_count > 0 && (
                      <div className="muted small">+{event.corroborating_sources_count} more sources</div>
                    )}
                  </td>
                </tr>
                {open === event.id && (
                  <tr className="detail-row">
                    <td colSpan={6}>
                      <p>{event.summary}</p>
                      {event.response_action && (
                        <p>
                          <strong>Response:</strong> {event.response_action}
                          {event.responding_authority && ` (${event.responding_authority})`}
                        </p>
                      )}
                      <p className="muted small">
                        Reported {formatDate(event.publication_date)} · {event.source_type} · language{' '}
                        {event.source_language || '?'}
                      </p>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      {data && pages > 1 && (
        <div className="pager">
          <button type="button" disabled={!data.previous} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" disabled={!data.next} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  )
}
