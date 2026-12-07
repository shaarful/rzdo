import SaveRounded from '@mui/icons-material/SaveRounded'
import UndoRounded from '@mui/icons-material/UndoRounded'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { type FormEvent, useEffect, useMemo, useState } from 'react'

import { Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'

import { type EditableField, type EventDetail, type EventEdit, useDiseaseNames, useEditEvent } from './api.ts'
import { FIELD_LABELS, LOCATION_TYPES, RECORD_KEYS } from './labels.ts'

type Kind = 'text' | 'number' | 'decimal' | 'date' | 'textarea' | 'disease' | 'location'

/** Fields that take the full width of the form; the rest sit two to a row. */
const WIDE = new Set<EditableField>(['response_action', 'summary'])

const LAYOUT: { title: string; fields: [EditableField, Kind][] }[] = [
  {
    title: 'Disease and host',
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
    <Panel component="form" onSubmit={save} className="event-form" title="Extracted fields">
      <Stack spacing={3}>
        {LAYOUT.map((group) => (
          <Box component="section" key={group.title}>
            <Typography variant="h3" sx={{ color: COLORS.primary, mb: 1.5 }}>
              {group.title}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
              {group.fields.map(([name, kind]) => {
                const id = `field-${name}`
                const wasEdited = event.edited_fields.includes(name)
                const value = draft[name]
                const set = (text: string) => setDraft({ ...draft, [name]: text })
                const isChanged = changed.includes(name)
                const isInvalid = invalid.includes(name)
                let hint: string | undefined
                if (name === 'disease' && event.disease_as_extracted) hint = `The article says “${event.disease_as_extracted}”.`
                else if (wasEdited && name !== 'disease') hint = `LLM: ${llmValue(event, name)}`
                if (isInvalid) hint = kind === 'number' ? 'Whole numbers only.' : 'A number, such as 23.81.'

                const common = {
                  id,
                  label: FIELD_LABELS[name],
                  value,
                  disabled: !editable,
                  error: isInvalid,
                  helperText: hint,
                  fullWidth: true,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value),
                  sx: {
                    gridColumn: WIDE.has(name) || kind === 'disease' ? '1 / -1' : undefined,
                    '& .MuiOutlinedInput-root': isChanged
                      ? { bgcolor: COLORS.accentFaint, '& .MuiOutlinedInput-notchedOutline': { borderColor: COLORS.accentEdge } }
                      : undefined,
                  },
                }
                if (kind === 'disease') {
                  return (
                    <TextField key={name} select {...common} slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
                      <MenuItem value="">
                        <em>Pick from the disease list</em>
                      </MenuItem>
                      {diseaseOptions.map((option) => (
                        <MenuItem key={option} value={option}>
                          {option}
                        </MenuItem>
                      ))}
                    </TextField>
                  )
                }
                if (kind === 'location') {
                  return (
                    <TextField key={name} select {...common} slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
                      {LOCATION_TYPES.map(([option, label]) => (
                        <MenuItem key={option} value={option}>
                          {label}
                        </MenuItem>
                      ))}
                    </TextField>
                  )
                }
                if (kind === 'textarea') {
                  return <TextField key={name} multiline rows={name === 'summary' ? 6 : 2} {...common} />
                }
                return (
                  <TextField
                    key={name}
                    type={kind === 'date' ? 'date' : 'text'}
                    {...common}
                    slotProps={{
                      inputLabel: kind === 'date' ? { shrink: true } : undefined,
                      htmlInput: { inputMode: kind === 'number' ? 'numeric' : kind === 'decimal' ? 'decimal' : undefined },
                    }}
                  />
                )
              })}
            </Box>
          </Box>
        ))}
      </Stack>
      {editable && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ mt: 3, pt: 2, borderTop: `1px solid ${COLORS.line}`, alignItems: { sm: 'center' } }}
        >
          <TextField
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why are you changing it? (optional)"
            slotProps={{ htmlInput: { 'aria-label': 'Note' } }}
            sx={{ flex: 1 }}
          />
          <Button
            type="submit"
            variant="contained"
            startIcon={<SaveRounded />}
            disabled={!dirty || invalid.length > 0 || edit.isPending}
          >
            Save changes
          </Button>
          <Button startIcon={<UndoRounded />} disabled={!dirty} onClick={() => setDraft(original)}>
            Undo
          </Button>
        </Stack>
      )}
      {dirty && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          {changed.length} {changed.length === 1 ? 'field' : 'fields'} changed: {changed.map((name) => FIELD_LABELS[name]).join(', ')}.
        </Typography>
      )}
      {edit.error && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {edit.error.message}
        </Typography>
      )}
    </Panel>
  )
}
