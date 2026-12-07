import CallMergeRounded from '@mui/icons-material/CallMergeRounded'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Radio from '@mui/material/Radio'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router'

import { Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'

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
    <Panel className="duplicates" title="Possible duplicates">
      {open.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No open suggestions.
        </Typography>
      )}
      <Stack spacing={2}>
        {open.map((duplicate) => (
          <Candidate key={duplicate.id} event={event} duplicate={duplicate} />
        ))}
      </Stack>
      {decided.length > 0 && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
          Decided earlier:{' '}
          {decided.map((d) => (
            <span key={d.id}>
              <Link component={RouterLink} to={`/moderation/events/${d.other.id}`}>
                event {d.other.id}
              </Link>{' '}
              ({d.status}){' '}
            </span>
          ))}
        </Typography>
      )}
    </Panel>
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
  const score = Math.round(duplicate.score * 100)

  function run() {
    const takeFields = differing.filter((name) => (chosen[name] ?? keep) !== keep)
    merge.mutate(
      { id: removed.id, into: kept.id, version: removed.version, take_fields: takeFields, note: '' },
      { onSuccess: (result) => navigate(`/moderation/events/${result.id}`) },
    )
  }

  const keepHeader = (which: 'this' | 'other') => (
    <FormControlLabel
      control={<Radio size="small" checked={keep === which} onChange={() => setKeep(which)} />}
      label={which === 'this' ? 'Keep this event' : `Keep event ${other.id}`}
      slotProps={{ typography: { sx: { fontWeight: 650, fontSize: '0.875rem', color: 'text.primary' } } }}
    />
  )

  return (
    <Paper variant="outlined" className="candidate" sx={{ overflow: 'hidden' }}>
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1, px: 2, py: 1.5, bgcolor: COLORS.surfaceAlt, borderBottom: `1px solid ${COLORS.line}` }}
      >
        <Box
          className="score"
          sx={{
            px: 1.25,
            py: 0.25,
            borderRadius: 999,
            fontWeight: 700,
            fontSize: '0.8125rem',
            bgcolor: score >= 85 ? COLORS.accentSoft : COLORS.sunken,
            color: score >= 85 ? COLORS.accentInk : COLORS.muted,
          }}
        >
          {score}% match
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {duplicate.reasons.join(', ')}
        </Typography>
        <Link component={RouterLink} to={`/moderation/events/${other.id}`} variant="body2" sx={{ fontWeight: 600 }}>
          Open event {other.id} ({STATUS_LABELS[other.status]})
        </Link>
      </Stack>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" className="compare">
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: '22%' }} />
              <TableCell>{keepHeader('this')}</TableCell>
              <TableCell>{keepHeader('other')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {COMPARED.map((name) => {
              const differs = differing.includes(name)
              const side = chosen[name] ?? keep
              return (
                <TableRow key={name} className={differs ? 'differs' : undefined} sx={differs ? { bgcolor: COLORS.accentFaint } : undefined}>
                  <TableCell component="th" scope="row" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    {FIELD_LABELS[name]}
                  </TableCell>
                  {(['this', 'other'] as const).map((which) => {
                    const value = text(which === 'this' ? event[name] : other[name])
                    return (
                      <TableCell key={which}>
                        {differs ? (
                          <FormControlLabel
                            control={
                              <Radio
                                size="small"
                                name={`${duplicate.id}-${name}`}
                                checked={side === which}
                                onChange={() => setChosen({ ...chosen, [name]: which })}
                              />
                            }
                            label={value}
                            slotProps={{ typography: { sx: { fontSize: '0.875rem', fontWeight: side === which ? 650 : 400 } } }}
                          />
                        ) : (
                          <Typography variant="body2" color="text.secondary">
                            {value}
                          </Typography>
                        )}
                      </TableCell>
                    )
                  })}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1, p: 2 }}>
        <Button
          variant="contained"
          startIcon={<CallMergeRounded />}
          disabled={!canMerge || merge.isPending}
          onClick={run}
        >
          Merge into {keep === 'this' ? 'this event' : `event ${other.id}`}
        </Button>
        <Button variant="outlined" disabled={dismiss.isPending} onClick={() => dismiss.mutate({ id: duplicate.id, note: '' })}>
          Not a duplicate
        </Button>
        {!canMerge && (
          <Typography variant="caption" color="text.secondary">
            Only pending or escalated events can be merged away.
          </Typography>
        )}
        {(merge.error || dismiss.error) && (
          <Typography variant="body2" color="error">
            {(merge.error ?? dismiss.error)?.message}
          </Typography>
        )}
      </Stack>
    </Paper>
  )
}
