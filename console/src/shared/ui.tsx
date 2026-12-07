import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Container from '@mui/material/Container'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import type { SxProps, Theme } from '@mui/material/styles'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import { Link as RouterLink } from 'react-router'

import { COLORS } from '../theme.ts'

/** The page's content column. "wide" for tables and the dashboard, "narrow" for reading. */
export function Page({ width = 'wide', children }: { width?: 'wide' | 'narrow'; children: ReactNode }) {
  return (
    <Container maxWidth={width === 'wide' ? 'xl' : 'md'} sx={{ py: { xs: 3, md: 4 } }}>
      {children}
    </Container>
  )
}

/** The page title row: a heading, an optional line under it, and actions on the right. */
export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
}) {
  return (
    <Box sx={{ mb: 3 }}>
      {back && <BackLink to={back.to}>{back.label}</BackLink>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'flex-end' } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h1">{title}</Typography>
          {subtitle && (
            <Typography variant="body1" color="text.secondary" sx={{ mt: 0.75, maxWidth: '70ch' }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && (
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            {actions}
          </Stack>
        )}
      </Stack>
    </Box>
  )
}

/** A white panel with a hairline border, an optional title and actions on the title row. */
export function Panel({
  title,
  actions,
  children,
  className,
  sx,
  component,
  onSubmit,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  sx?: SxProps<Theme>
  component?: 'form' | 'section' | 'div'
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void
}) {
  const cls = ['panel', className].filter(Boolean).join(' ')
  return (
    <Paper
      variant="outlined"
      className={cls}
      component={component ?? 'div'}
      onSubmit={onSubmit}
      sx={[{ p: { xs: 2, md: 2.5 }, minWidth: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {(title || actions) && (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
          {title && (
            <Typography variant="h2" sx={{ flex: 1, minWidth: 0 }}>
              {title}
            </Typography>
          )}
          {actions}
        </Stack>
      )}
      {children}
    </Paper>
  )
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      component={RouterLink}
      to={to}
      variant="body2"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mb: 1.5, fontWeight: 600 }}
    >
      <ArrowBackRounded sx={{ fontSize: 18 }} />
      {children}
    </Link>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', color: 'text.secondary', py: 3 }}>
      <CircularProgress size={18} thickness={5} />
      <Typography variant="body2">{label}</Typography>
    </Stack>
  )
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <Alert severity="error" variant="outlined" sx={{ my: 1.5 }}>
      {children}
    </Alert>
  )
}

/** What an empty list says: what is missing, and where to go next. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Box
      sx={{
        py: 5,
        px: 2,
        textAlign: 'center',
        color: 'text.secondary',
        border: `1px dashed ${COLORS.line}`,
        borderRadius: 3,
        bgcolor: COLORS.surfaceAlt,
      }}
    >
      <Typography variant="body1">{children}</Typography>
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  )
}

/** A native date input with the label kept above it. */
export function DateField({
  label,
  value,
  onChange,
  required,
  disabled,
  id,
  sx,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  disabled?: boolean
  id?: string
  sx?: SxProps<Theme>
}) {
  return (
    <TextField
      id={id}
      type="date"
      label={label}
      value={value}
      required={required}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ inputLabel: { shrink: true } }}
      sx={[{ width: 160 }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  )
}

/** HTML written by the engine (sanitised Markdown and templates), set in readable type. */
export function Prose({ html, small }: { html: string; small?: boolean }) {
  return (
    <Box
      className="prose"
      dangerouslySetInnerHTML={{ __html: html }}
      sx={{
        fontSize: small ? '0.875rem' : '1rem',
        lineHeight: 1.7,
        maxWidth: '72ch',
        '& h1, & h2, & h3': { lineHeight: 1.3, mt: 3, mb: 1, fontWeight: 680 },
        '& h2': { fontSize: '1.25rem' },
        '& h3': { fontSize: '1.0625rem' },
        '& p, & ul, & ol': { my: 1.25 },
        '& li + li': { mt: 0.5 },
        '& img': { maxWidth: '100%', height: 'auto', borderRadius: 2 },
        '& table': { borderCollapse: 'collapse', my: 2 },
        '& th, & td': { border: `1px solid ${COLORS.line}`, px: 1.25, py: 0.75, textAlign: 'left' },
        '& code': { fontSize: '0.875em', bgcolor: COLORS.sunken, px: 0.5, borderRadius: 1 },
        '& blockquote': { borderLeft: `3px solid ${COLORS.accentEdge}`, m: 0, pl: 2, color: 'text.secondary' },
      }}
    />
  )
}
