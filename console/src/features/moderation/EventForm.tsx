import { type FormEvent, useEffect, useMemo, useState } from 'react'

import { type EditableField, type EventDetail, type EventEdit, useDiseaseNames, useEditEvent } from './api.ts'
import { FIELD_LABELS, LOCATION_TYPES, RECORD_KEYS } from './labels.ts'

type Kind = 'text' | 'number' | 'decimal' | 'date' | 'textarea' | 'disease' | 'location'

const LAYOUT: { title: string; fields: [EditableField, Kind][] }[] = [
  {
    title: 'Disease',
    fields: [
      ['disease', 'disease'],
      ['host', 'text'],
      ['affected_population_size', 'number'],
    ],
  },
  {
    title: 'Place',
    fields: [
      ['country', 'text'],
      ['division', 'text'],
      ['district', 'text'],
      ['village', 'text'],
      ['latitude', 'decimal'],
      ['longitude', 'decimal'],
      ['location_type', 'location'],
    ],
  },
  {
    title: 'Dates and counts',
    fields: [
      ['event_date', 'date'],
      ['publication_date', 'date'],
      ['confirmed_case_count', 'number'],
      ['suspected_case_count', 'number'],
      ['fatality_count', 'number'],
    ],
  },
  {
    title: 'Response',
    fields: [
      ['response_action', 'textarea'],
      ['responding_authority', 'text'],
      ['summary', 'textarea'],
    ],
  },
]

const KINDS = Object.fromEntries(LAYOUT.flatMap((group) => group.fields)) as Record<EditableField, Kind>
const FIELDS = Object.keys(KINDS) as EditableField[]

type Draft = Record<EditableField, string>

function draftOf(event: EventDetail): Draft {
  return Object.fromEntries(
    FIELDS.map((name) => {
      const value = event[name]
      return [name, value === null || value === undefined ? '' : String(value)]
    }),
  ) as Draft
}

/** The value the API expects for a field, from what was typed. */
function apiValue(name: EditableField, text: string): unknown {
  const kind = KINDS[name]
  const trimmed = text.trim()
  if (kind === 'number' || kind === 'decimal') return trimmed === '' ? null : Number(trimmed)
  if (kind === 'date') return trimmed === '' ? null : trimmed
  return text
}

function llmValue(event: EventDetail, name: EditableField): string {
  const value = event.llm_original[RECORD_KEYS[name] ?? name]
  return value === null || value === undefined || value === '' ? 'empty' : String(value)
}

export function EventForm({ event, onDirtyChange }: { event: EventDetail; onDirtyChange: (dirty: boolean) => void }) {
  const original = useMemo(() => draftOf(event), [event])
  const [draft, setDraft] = useState<Draft>(original)
  const [note, setNote] = useState('')
  const edit = useEditEvent(event.id)
  const { data: diseases } = useDiseaseNames()
  const editable = !['merged', 'withdrawn'].includes(event.status)

  const changed = FIELDS.filter((name) => draft[name] !== original[name])
  const dirty = changed.length > 0
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])

  const invalid = FIELDS.filter((name) => {
    const kind = KINDS[name]
    const text = draft[name].trim()
    if (text === '') return false
    if (kind === 'number') return !/^\d+$/.test(text)
    if (kind === 'decimal') return Number.isNaN(Number(text))
    return false
  })

  function save(e: FormEvent) {
    e.preventDefault()
    if (!dirty || invalid.length) return
    const body: Record<string, unknown> = { version: event.version, note }
    for (const name of changed) body[name] = apiValue(name, draft[name])
    edit.mutate(body as EventEdit, {
      onSuccess: (saved) => {
        setDraft(draftOf(saved))
        setNote('')
      },
    })
  }

  const diseaseOptions = diseases ?? []

  return (
    <form className="panel event-form" onSubmit={save}>
      {LAYOUT.map((group) => (
        <fieldset key={group.title} disabled={!editable}>
          <legend>{group.title}</legend>
          {group.fields.map(([name, kind]) => {
            const id = `field-${name}`
            const wasEdited = event.edited_fields.includes(name)
            const value = draft[name]
            const set = (text: string) => setDraft({ ...draft, [name]: text })
            let input
            if (kind === 'disease') {
              input = (
                <select id={id} value={value} onChange={(e) => set(e.target.value)}>
                  <option value="">— pick from the disease list —</option>
                  {diseaseOptions.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              )
            } else if (kind === 'location') {
              input = (
                <select id={id} value={value} onChange={(e) => set(e.target.value)}>
                  {LOCATION_TYPES.map(([option, label]) => (
                    <option key={option} value={option}>
                      {label}
                    </option>
                  ))}
                </select>
              )
            } else if (kind === 'textarea') {
              input = <textarea id={id} value={value} rows={name === 'summary' ? 6 : 2} onChange={(e) => set(e.target.value)} />
            } else {
              input = (
                <input
                  id={id}
                  type={kind === 'date' ? 'date' : 'text'}
                  inputMode={kind === 'number' ? 'numeric' : kind === 'decimal' ? 'decimal' : undefined}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
              )
            }
            return (
              <div
                key={name}
                className={['field', changed.includes(name) ? 'changed' : '', invalid.includes(name) ? 'invalid' : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                <label htmlFor={id}>{FIELD_LABELS[name]}</label>
                {input}
                {name === 'disease' && event.disease_as_extracted && (
                  <div className="hint">The article says “{event.disease_as_extracted}”.</div>
                )}
                {wasEdited && name !== 'disease' && <div className="hint">LLM: {llmValue(event, name)}</div>}
              </div>
            )
          })}
        </fieldset>
      ))}
      {editable && (
        <div className="form-actions">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why are you changing it? (optional)"
            aria-label="Note"
          />
          <button type="submit" className="button" disabled={!dirty || invalid.length > 0 || edit.isPending}>
            Save changes
          </button>
          <button type="button" className="button secondary" disabled={!dirty} onClick={() => setDraft(original)}>
            Undo
          </button>
        </div>
      )}
      {invalid.length > 0 && <p className="error">Check: {invalid.map((name) => FIELD_LABELS[name]).join(', ')}</p>}
      {edit.error && <p className="error">{edit.error.message}</p>}
    </form>
  )
}
