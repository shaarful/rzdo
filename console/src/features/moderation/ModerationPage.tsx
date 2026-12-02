import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { formatDate, formatNumber, timeAgo } from '../../shared/format.ts'
import { type QueueFilters, type Tab, filtersFrom, useDiseaseNames, useModerationSummary, useQueue } from './api.ts'
import { FLAG_LABELS, STATUS_LABELS } from './labels.ts'

const TABS: { id: Tab; label: string; count?: 'pending' | 'escalated' | 'flagged' }[] = [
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
    <section className="moderation">
      <div className="page-head">
        <h1>Moderation</h1>
        {summary && summary.duplicates > 0 && (
          <span className="muted">{summary.duplicates} possible duplicates waiting</span>
        )}
      </div>

      <nav className="tabs" aria-label="Queue">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={filters.tab === tab.id ? 'tab active' : 'tab'}
            onClick={() => update({ tab: tab.id })}
          >
            {tab.label}
            {tab.count && summary && <span className="count">{summary[tab.count]}</span>}
          </button>
        ))}
      </nav>

      <div className="filters">
        <form onSubmit={submitSearch} className="search">
          <input
            type="search"
            placeholder="Search disease, place or summary"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search"
          />
        </form>
        <select value={filters.disease ?? ''} onChange={(e) => update({ disease: e.target.value })} aria-label="Disease">
          <option value="">All diseases</option>
          {diseases?.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select value={filters.flag ?? ''} onChange={(e) => update({ flag: e.target.value })} aria-label="Flag">
          <option value="">Any flag</option>
          {Object.entries(FLAG_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={filters.country ?? ''}
          onChange={(e) => update({ country: e.target.value })}
          placeholder="Country"
          aria-label="Country"
          className="short"
        />
        <label className="inline">
          From
          <input type="date" value={filters.date_from ?? ''} onChange={(e) => update({ date_from: e.target.value })} />
        </label>
        <label className="inline">
          To
          <input type="date" value={filters.date_to ?? ''} onChange={(e) => update({ date_to: e.target.value })} />
        </label>
        <select value={filters.ordering} onChange={(e) => update({ ordering: e.target.value })} aria-label="Sort">
          {ORDERINGS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="error">Could not load the queue: {error.message}</p>}
      {isPending && <p className="muted">Loading…</p>}
      {page && page.results.length === 0 && <p className="empty">Nothing here. The queue is clear.</p>}
      {page && page.results.length > 0 && (
        <table className={isFetching ? 'data loading' : 'data'}>
          <thead>
            <tr>
              <th>Event</th>
              <th>Date</th>
              <th className="num">Cases</th>
              <th className="num">Deaths</th>
              <th>Source</th>
              <th>Flags</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {page.results.map((event) => (
              <tr key={event.id}>
                <td>
                  <Link to={`/moderation/events/${event.id}${reviewSuffix}`} className="event-link">
                    {event.disease || <em>{event.disease_as_extracted || 'Unknown disease'}</em>}
                  </Link>
                  <div className="muted small">{event.place || 'Unknown place'}</div>
                </td>
                <td>{formatDate(event.reference_date)}</td>
                <td className="num">
                  {formatNumber(event.confirmed_case_count)}
                  {event.suspected_case_count ? (
                    <div className="muted small">+{formatNumber(event.suspected_case_count)} suspected</div>
                  ) : null}
                </td>
                <td className="num">{formatNumber(event.fatality_count)}</td>
                <td>
                  {event.source_name ?? '—'}
                  {event.source_count > 1 && <span className="muted small"> +{event.source_count - 1}</span>}
                  <div className="muted small">{timeAgo(event.created_at)}</div>
                </td>
                <td>
                  {event.flags.map((flag) => (
                    <span key={flag} className={`flag flag-${flag}`}>
                      {FLAG_LABELS[flag] ?? flag}
                    </span>
                  ))}
                </td>
                <td>
                  <span className={`status status-${event.status}`}>{STATUS_LABELS[event.status]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && pages > 1 && (
        <div className="pager">
          <button type="button" disabled={!page.previous} onClick={() => update({ page: (filters.page ?? 1) - 1 })}>
            Previous
          </button>
          <span>
            Page {filters.page ?? 1} of {pages} ({formatNumber(page.count)} events)
          </span>
          <button type="button" disabled={!page.next} onClick={() => update({ page: (filters.page ?? 1) + 1 })}>
            Next
          </button>
        </div>
      )}
    </section>
  )
}
