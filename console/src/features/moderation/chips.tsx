import Chip from '@mui/material/Chip'

import type { EventStatus } from './api.ts'
import { FLAG_LABELS, STATUS_LABELS } from './labels.ts'

const STATUS_TONES: Record<EventStatus, { bg: string; fg: string }> = {
  pending: { bg: '#FBEFD3', fg: '#7A5000' },
  approved: { bg: '#DDF0E4', fg: '#1E5C38' },
  rejected: { bg: '#F8E0DE', fg: '#8E2219' },
  escalated: { bg: '#ECE5F5', fg: '#4F3577' },
  merged: { bg: '#E8ECEE', fg: '#46555C' },
  withdrawn: { bg: '#E8ECEE', fg: '#46555C' },
}

export function StatusChip({ status, size = 'small' }: { status: EventStatus; size?: 'small' | 'medium' }) {
  const tone = STATUS_TONES[status]
  return (
    <Chip
      className={`status status-${status}`}
      size={size}
      label={STATUS_LABELS[status]}
      sx={{ bgcolor: tone.bg, color: tone.fg }}
    />
  )
}

export function FlagChip({ flag }: { flag: string }) {
  const info = flag === 'snippet_only' || flag === 'source_updated'
  return (
    <Chip
      className={`flag flag-${flag}`}
      size="small"
      variant="outlined"
      label={FLAG_LABELS[flag] ?? flag}
      sx={{
        borderColor: info ? '#A9C4D6' : '#E3C27A',
        color: info ? '#2F5670' : '#7A5000',
        bgcolor: info ? '#F1F6FA' : '#FFF8E8',
        fontWeight: 600,
      }}
    />
  )
}
