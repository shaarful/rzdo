import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { formatDate, formatDateTime } from '../../shared/format.ts'
import { hasRole, useMe } from '../auth/useMe.ts'
import { type Decision, type EventDetail, filtersFrom, nextInQueue, useAudit, useDecide, useEvent } from './api.ts'
import { DuplicatesPanel } from './DuplicatesPanel.tsx'
import { EventForm } from './EventForm.tsx'
import { FLAG_HELP, FLAG_LABELS, STATUS_LABELS } from './labels.ts'

const PROMPTS: Record<Decision, { label: string; placeholder: string; required: boolean }> = {
  approve: { label: 'Approve', placeholder: 'Note (optional)', required: false },
  reject: { label: 'Reject', placeholder: 'Why is it rejected? (required)', required: true },
  escalate: { label: 'Escalate', placeholder: 'What should a senior reviewer look at? (required)', required: true },
  reopen: { label: 'Reopen', placeholder: 'Why reopen it? (required)', required: true },
}

/** One event: the article, the editable fields, duplicates, actions and history (FR-17 to FR-19). */
export function EventReviewPage() {
  const id = Number(useParams().id)
  const { data: event, error, isPending } = useEvent(id)

  if (isPending) return <p className="muted">Loading…</p>
  if (error) return <p className="error">Could not load event {id}: {error.message}</p>
  return <Review key={event.id} event={event} />
}

function Review({ event }: { event: EventDetail }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { data: me } = useMe()
  const [dirty, setDirty] = useState(false)
  const [tab, setTab] = useState<'review' | 'history'>('review')
  const queueLink = `/moderation${params.toString() ? `?${params.toString()}` : ''}`

  async function goToNext() {
    const { id } = await nextInQueue(event.id, filtersFrom(params))
    navigate(id ? `/moderation/events/${id}?${params.toString()}` : queueLink)
  }

  return (
    <section className="review">
      <div className="review-head">
        <Link to={queueLink} className="back">
          ← Queue
        </Link>
        <h1>{event.title}</h1>
        <span className={`status status-${event.status}`}>{STATUS_LABELS[event.status]}</span>
        {event.merged_into && (
          <Link to={`/moderation/events/${event.merged_into}`}>Merged into event {event.merged_into}</Link>
        )}
      </div>
      {event.flags.length > 0 && (
        <ul className="flag-list">
          {event.flags.map((flag) => (
            <li key={flag}>
              <span className={`flag flag-${flag}`}>{FLAG_LABELS[flag] ?? flag}</span> {FLAG_HELP[flag]}
            </li>
          ))}
        </ul>
      )}
      {event.reviewed_by && (
        <p className="muted small">
          {STATUS_LABELS[event.status]} by {event.reviewed_by} on {formatDateTime(event.reviewed_at)}
          {event.review_note && <>: “{event.review_note}”</>}
        </p>
      )}

      <nav className="tabs">
        <button type="button" className={tab === 'review' ? 'tab active' : 'tab'} onClick={() => setTab('review')}>
          Review
        </button>
        <button type="button" className={tab === 'history' ? 'tab active' : 'tab'} onClick={() => setTab('history')}>
          History
        </button>
      </nav>

      {tab === 'history' ? (
        <History id={event.id} />
      ) : (
        <>
          <div className="review-columns">
            <ArticlePanel event={event} />
            <EventForm event={event} onDirtyChange={setDirty} />
          </div>
          <DuplicatesPanel event={event} />
        </>
      )}

      <ActionBar
        event={event}
        isAdmin={hasRole(me, 'Admin')}
        dirty={dirty}
        onDone={(decision) => (decision === 'reopen' ? undefined : goToNext())}
      />
    </section>
  )
}

function ArticlePanel({ event }: { event: EventDetail }) {
  const [index, setIndex] = useState(0)
  const [original, setOriginal] = useState(false)
  const source = event.sources[index]
  if (!source) {
    return (
      <div className="panel article">
        {event.merged_into ? (
          <>
            This event was merged. Its articles are now on{' '}
            <Link to={`/moderation/events/${event.merged_into}`}>event {event.merged_into}</Link>.
          </>
        ) : (
          'No article is linked to this event.'
        )}
      </div>
    )
  }
  const article = source.article
  const translated = Boolean(article.translated_body)
  const title = !original && article.translated_title ? article.translated_title : article.title
  const body = !original && translated ? article.translated_body : article.body

  return (
    <div className="panel article">
      {event.sources.length > 1 && (
        <div className="source-switch">
          {event.sources.map((s, i) => (
            <button key={s.id} type="button" className={i === index ? 'chip active' : 'chip'} onClick={() => setIndex(i)}>
              {s.article.source_name}
              {s.is_primary ? ' (first)' : ''}
            </button>
          ))}
        </div>
      )}
      <div className="article-meta">
        <strong>{article.source_name}</strong> · {article.source_type || 'web'} · {article.language || '?'} ·{' '}
        {formatDate(article.published_at)}
        {article.snippet_only && <span className="flag flag-snippet_only">Snippet only</span>}
      </div>
      <h2>{title}</h2>
      <a href={article.url} target="_blank" rel="noreferrer noopener" className="small">
        Open the original page ↗
      </a>
      {translated && (
        <label className="inline small toggle">
          <input type="checkbox" checked={original} onChange={(e) => setOriginal(e.target.checked)} /> Show the
          original language
        </label>
      )}
      {article.summary && (
        <div className="summary-box">
          <div className="label">LLM summary</div>
          {article.summary}
        </div>
      )}
      <div className="article-body">{body}</div>
    </div>
  )
}

function ActionBar({
  event,
  isAdmin,
  dirty,
  onDone,
}: {
  event: EventDetail
  isAdmin: boolean
  dirty: boolean
  onDone: (decision: Decision) => void
}) {
  const decide = useDecide(event.id)
  const [choice, setChoice] = useState<Decision | null>(null)
  const [text, setText] = useState('')

  const escalated = event.status === 'escalated'
  const open = event.status === 'pending' || escalated
  const available: Decision[] = []
  if (open && (!escalated || isAdmin)) available.push('approve', 'reject')
  if (event.status === 'pending') available.push('escalate')
  if (isAdmin && (event.status === 'approved' || event.status === 'rejected')) available.push('reopen')

  if (available.length === 0) {
    return escalated ? (
      <div className="action-bar muted">Escalated events are decided by an administrator.</div>
    ) : null
  }

  function run(decision: Decision) {
    if (PROMPTS[decision].required && !text.trim()) return
    decide.mutate(
      { decision, version: event.version, text },
      {
        onSuccess: () => {
          setChoice(null)
          setText('')
          onDone(decision)
        },
      },
    )
  }

  return (
    <div className="action-bar">
      {dirty && <span className="muted">Save or undo your changes first.</span>}
      {choice ? (
        <div className="action-prompt">
          <textarea
            autoFocus
            value={text}
            placeholder={PROMPTS[choice].placeholder}
            onChange={(e) => setText(e.target.value)}
            rows={2}
          />
          <button
            type="button"
            className={`button ${choice}`}
            disabled={decide.isPending || (PROMPTS[choice].required && !text.trim())}
            onClick={() => run(choice)}
          >
            {PROMPTS[choice].label}
          </button>
          <button type="button" className="button secondary" onClick={() => setChoice(null)}>
            Cancel
          </button>
        </div>
      ) : (
        available.map((decision) => (
          <button
            key={decision}
            type="button"
            className={`button ${decision}`}
            disabled={dirty || decide.isPending || (decision === 'approve' && !event.disease)}
            title={decision === 'approve' && !event.disease ? 'Pick the disease first' : undefined}
            onClick={() => (decision === 'approve' ? run('approve') : setChoice(decision))}
          >
            {decision === 'approve' ? 'Approve and next' : PROMPTS[decision].label}
          </button>
        ))
      )}
      {decide.error && <span className="error">{decide.error.message}</span>}
    </div>
  )
}

function History({ id }: { id: number }) {
  const { data: entries, isPending } = useAudit(id)
  if (isPending) return <p className="muted">Loading…</p>
  return (
    <ol className="history">
      {entries?.map((entry) => (
        <li key={entry.id}>
          <div>
            <strong>{entry.action_label}</strong> by {entry.actor || 'the system'}{' '}
            <span className="muted">{formatDateTime(entry.created_at)}</span>
          </div>
          {entry.note && <div className="note">{entry.note}</div>}
          {Object.keys(entry.changes).length > 0 && (
            <table className="changes">
              <tbody>
                {Object.entries(entry.changes).map(([field, change]) => {
                  const [before, after] = change as [unknown, unknown]
                  return (
                    <tr key={field}>
                      <th>{field}</th>
                      <td className="before">{show(before)}</td>
                      <td>→</td>
                      <td>{show(after)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </li>
      ))}
    </ol>
  )
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.join(', ') || '—'
  return String(value)
}
