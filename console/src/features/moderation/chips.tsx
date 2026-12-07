import Chip from '@mui/material/Chip'

import { COLORS } from '../../theme.ts'
import type { EventStatus } from './api.ts'
import { FLAG_LABELS, STATUS_LABELS } from './labels.ts'

const STATUS_TONES: Record<EventStatus, { bg: string; fg: string }> = {
  pending: { bg: COLORS.accentSoft, fg: COLORS.accentInk },
  approved: { bg: COLORS.greenSoft, fg: COLORS.greenInk },
  rejected: { bg: COLORS.redSoft, fg: COLORS.redInk },
  escalated: { bg: COLORS.violetSoft, fg: COLORS.violetInk },
  merged: { bg: COLORS.sunken, fg: COLORS.neutralInk },
  withdrawn: { bg: COLORS.sunken, fg: COLORS.neutralInk },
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
        borderColor: info ? COLORS.blueLine : COLORS.accentLine,
        color: info ? COLORS.blueInk : COLORS.accentInk,
        bgcolor: info ? COLORS.blueSoft : COLORS.accentFaint,
        fontWeight: 600,
      }}
    />
  )
}
