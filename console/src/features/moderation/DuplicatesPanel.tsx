import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { type Duplicate, type EditableField, type EventDetail, type EventFields, useDismissDuplicate, useMerge } from './api.ts'
import { FIELD_LABELS, STATUS_LABELS } from './labels.ts'

const COMPARED: EditableField[] = [
  'disease',
  'host',
  'country',
  'division',
  'district',
  'village',
  'event_date',
  'publication_date',
  'confirmed_case_count',
  'suspected_case_count',
  'fatality_count',
  'responding_authority',
]

function text(value: unknown): string {
  return value === null || value === undefined || value === '' ? '—' : String(value)
}

/** FR-17: possible duplicates, merged or kept apart only when the moderator decides. */
export function DuplicatesPanel({ event }: { event: EventDetail }) {
  const open = event.duplicates.filter((d) => d.status === 'open')
  const decided = event.duplicates.filter((d) => d.status !== 'open')
  if (event.duplicates.length === 0) return null

  return (
    <div className="panel duplicates">
      <h2>Possible duplicates</h2>
      {open.length === 0 && <p className="muted">No open suggestions.</p>}
      {open.map((duplicate) => (
        <Candidate key={duplicate.id} event={event} duplicate={duplicate} />
      ))}
      {decided.length > 0 && (
        <p className="muted small">
          Decided earlier:{' '}
          {decided.map((d) => (
            <span key={d.id}>
              <Link to={`/moderation/events/${d.other.id}`}>event {d.other.id}</Link> ({d.status}){' '}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

function Candidate({ event, duplicate }: { event: EventDetail; duplicate: Duplicate }) {
  const other = duplicate.other as EventFields
  const navigate = useNavigate()
  const merge = useMerge()
  const dismiss = useDismissDuplicate()
  // Which side to keep, and for each differing field which side's value to keep.
  const [keep, setKeep] = useState<'this' | 'other'>(other.status === 'approved' ? 'other' : 'this')
  const differing = COMPARED.filter((name) => text(event[name]) !== text(other[name]))
  const [chosen, setChosen] = useState<Record<string, 'this' | 'other'>>({})

  const mergeable = (e: { status: string }) => e.status === 'pending' || e.status === 'escalated'
  const kept = keep === 'this' ? event : other
  const removed = keep === 'this' ? other : event
  const canMerge = mergeable(removed) && ['pending', 'escalated', 'approved'].includes(kept.status)

  function run() {
    const takeFields = differing.filter((name) => (chosen[name] ?? keep) !== keep)
    merge.mutate(
      { id: removed.id, into: kept.id, version: removed.version, take_fields: takeFields, note: '' },
      { onSuccess: (result) => navigate(`/moderation/events/${result.id}`) },
    )
  }

  return (
    <div className="candidate">
      <div className="candidate-head">
        <span className="score">{Math.round(duplicate.score * 100)}% match</span>
        <span className="muted">{duplicate.reasons.join(' · ')}</span>
        <Link to={`/moderation/events/${other.id}`} className="small">
          Open event {other.id} ({STATUS_LABELS[other.status]})
        </Link>
      </div>
      <table className="compare">
        <thead>
          <tr>
            <th />
            <th>
              <label>
                <input type="radio" checked={keep === 'this'} onChange={() => setKeep('this')} /> Keep this event
              </label>
            </th>
            <th>
              <label>
                <input type="radio" checked={keep === 'other'} onChange={() => setKeep('other')} /> Keep event{' '}
                {other.id}
              </label>
            </th>
          </tr>
        </thead>
        <tbody>
          {COMPARED.map((name) => {
            const differs = differing.includes(name)
            const side = chosen[name] ?? keep
            return (
              <tr key={name} className={differs ? 'differs' : undefined}>
                <th>{FIELD_LABELS[name]}</th>
                {(['this', 'other'] as const).map((which) => (
                  <td key={which}>
                    {differs ? (
                      <label>
                        <input
                          type="radio"
                          name={`${duplicate.id}-${name}`}
                          checked={side === which}
                          onChange={() => setChosen({ ...chosen, [name]: which })}
                        />{' '}
                        {text(which === 'this' ? event[name] : other[name])}
                      </label>
                    ) : (
                      text(which === 'this' ? event[name] : other[name])
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="candidate-actions">
        <button type="button" className="button" disabled={!canMerge || merge.isPending} onClick={run}>
          Merge into {keep === 'this' ? 'this event' : `event ${other.id}`}
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={dismiss.isPending}
          onClick={() => dismiss.mutate({ id: duplicate.id, note: '' })}
        >
          Not a duplicate
        </button>
        {!canMerge && <span className="muted small">Only pending or escalated events can be merged away.</span>}
        {(merge.error || dismiss.error) && <span className="error">{(merge.error ?? dismiss.error)?.message}</span>}
      </div>
    </div>
  )
}
