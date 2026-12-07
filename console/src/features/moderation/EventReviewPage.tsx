import CheckRounded from '@mui/icons-material/CheckRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded'
import ReplayRounded from '@mui/icons-material/ReplayRounded'
import ReportProblemOutlined from '@mui/icons-material/ReportProblemOutlined'
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Grid from '@mui/material/Grid'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { type ReactNode, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router'

import { formatDate, formatDateTime } from '../../shared/format.ts'
import { BackLink, ErrorMessage, Loading, Page, Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { hasRole, useMe } from '../auth/useMe.ts'
import { type Decision, type EventDetail, filtersFrom, nextInQueue, useAudit, useDecide, useEvent } from './api.ts'
import { FlagChip, StatusChip } from './chips.tsx'
import { DuplicatesPanel } from './DuplicatesPanel.tsx'
import { EventForm } from './EventForm.tsx'
import { FLAG_HELP, STATUS_LABELS } from './labels.ts'

const PROMPTS: Record<Decision, { label: string; placeholder: string; required: boolean }> = {
  approve: { label: 'Approve', placeholder: 'Note (optional)', required: false },
  reject: { label: 'Reject', placeholder: 'Why is it rejected? (required)', required: true },
  escalate: { label: 'Escalate', placeholder: 'What should a senior reviewer look at? (required)', required: true },
  reopen: { label: 'Reopen', placeholder: 'Why reopen it? (required)', required: true },
}

const DECISION_STYLE: Record<Decision, { icon: ReactNode; color: 'success' | 'error' | 'primary'; variant: 'contained' | 'outlined'; sx?: object }> = {
  approve: { icon: <CheckRounded />, color: 'success', variant: 'contained' },
  reject: { icon: <CloseRounded />, color: 'error', variant: 'outlined' },
  escalate: {
    icon: <TrendingUpRounded />,
    color: 'primary',
    variant: 'outlined',
    sx: { color: COLORS.violet, borderColor: COLORS.violetLine, '&:hover': { borderColor: COLORS.violet, bgcolor: COLORS.violetSoft } },
  },
  reopen: { icon: <ReplayRounded />, color: 'primary', variant: 'outlined' },
}

/** One event: the article, the editable fields, duplicates, actions and history (FR-17 to FR-19). */
export function EventReviewPage() {
  const id = Number(useParams().id)
  const { data: event, error, isPending } = useEvent(id)

  if (isPending) {
    return (
      <Page>
        <Loading />
      </Page>
    )
  }
  if (error) {
    return (
      <Page>
        <ErrorMessage>
          Could not load event {id}: {error.message}
        </ErrorMessage>
      </Page>
    )
  }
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
    <Page>
      <Box className="review">
        <BackLink to={queueLink}>Queue</BackLink>
        <Stack
          className="review-head"
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          sx={{ alignItems: { md: 'center' }, mb: 1.5 }}
        >
          <Typography variant="h1" sx={{ fontSize: { xs: '1.5rem', md: '1.75rem' } }}>
            {event.title}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flex: 'none' }}>
            <StatusChip status={event.status} size="medium" />
            {event.merged_into && (
              <Link component={RouterLink} to={`/moderation/events/${event.merged_into}`} sx={{ fontWeight: 600 }}>
                Merged into event {event.merged_into}
              </Link>
            )}
          </Stack>
        </Stack>

        {event.reviewed_by && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {STATUS_LABELS[event.status]} by {event.reviewed_by} on {formatDateTime(event.reviewed_at)}
            {event.review_note && <>: “{event.review_note}”</>}
          </Typography>
        )}

        {event.flags.length > 0 && (
          <Alert
            severity="warning"
            variant="outlined"
            icon={<ReportProblemOutlined />}
            sx={{ mb: 2, bgcolor: COLORS.accentFaint, borderColor: COLORS.accentLine }}
          >
            <Box component="ul" className="flag-list" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
              {event.flags.map((flag) => (
                <Box component="li" key={flag} sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <FlagChip flag={flag} />
                  <Typography variant="body2">{FLAG_HELP[flag]}</Typography>
                </Box>
              ))}
            </Box>
          </Alert>
        )}

        <Tabs value={tab} onChange={(_, value: 'review' | 'history') => setTab(value)} sx={{ mb: 2, borderBottom: `1px solid ${COLORS.line}` }}>
          <Tab value="review" label="Review" />
          <Tab value="history" label="History" />
        </Tabs>

        {tab === 'history' ? (
          <History id={event.id} />
        ) : (
          <Stack spacing={3}>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, lg: 6 }}>
                <ArticlePanel event={event} />
              </Grid>
              <Grid size={{ xs: 12, lg: 6 }}>
                <EventForm event={event} onDirtyChange={setDirty} />
              </Grid>
            </Grid>
            <DuplicatesPanel event={event} />
          </Stack>
        )}

        <ActionBar
          event={event}
          isAdmin={hasRole(me, 'Admin')}
          dirty={dirty}
          onDone={(decision) => (decision === 'reopen' ? undefined : goToNext())}
        />
      </Box>
    </Page>
  )
}

function ArticlePanel({ event }: { event: EventDetail }) {
  const [index, setIndex] = useState(0)
  const [original, setOriginal] = useState(false)
  const source = event.sources[index]
  if (!source) {
    return (
      <Panel className="article">
        <Typography color="text.secondary">
          {event.merged_into ? (
            <>
              This event was merged. Its articles are now on{' '}
              <Link component={RouterLink} to={`/moderation/events/${event.merged_into}`}>
                event {event.merged_into}
              </Link>
              .
            </>
          ) : (
            'No article is linked to this event.'
          )}
        </Typography>
      </Panel>
    )
  }
  const article = source.article
  const translated = Boolean(article.translated_body)
  const title = !original && article.translated_title ? article.translated_title : article.title
  const body = !original && translated ? article.translated_body : article.body

  return (
    <Panel
      className="article"
      sx={{
        position: { lg: 'sticky' },
        top: { lg: 88 },
        maxHeight: { lg: 'calc(100vh - 120px)' },
        overflowY: { lg: 'auto' },
      }}
    >
      {event.sources.length > 1 && (
        <Stack direction="row" className="source-switch" sx={{ flexWrap: 'wrap', gap: 0.75, mb: 2 }}>
          {event.sources.map((s, i) => (
            <Chip
              key={s.id}
              className="chip"
              clickable
              color={i === index ? 'primary' : 'default'}
              variant={i === index ? 'filled' : 'outlined'}
              label={`${s.article.source_name}${s.is_primary ? ' (first)' : ''}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </Stack>
      )}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {article.source_name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {article.source_type || 'web'}, {article.language || 'language unknown'}, {formatDate(article.published_at)}
        </Typography>
        {article.snippet_only && <FlagChip flag="snippet_only" />}
      </Stack>
      <Typography variant="h2" sx={{ fontSize: '1.3125rem', mt: 1, mb: 0.75 }}>
        {title}
      </Typography>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Link href={article.url} target="_blank" rel="noreferrer noopener" variant="body2" sx={{ display: 'inline-flex', gap: 0.5, alignItems: 'center', fontWeight: 600 }}>
          Open the original page <OpenInNewRounded sx={{ fontSize: 16 }} />
        </Link>
        {translated && (
          <FormControlLabel
            control={<Switch size="small" checked={original} onChange={(e) => setOriginal(e.target.checked)} />}
            label={<Typography variant="body2">Show the original language</Typography>}
          />
        )}
      </Stack>
      {article.summary && (
        <Box sx={{ mt: 2, p: 1.75, borderRadius: 2, bgcolor: COLORS.primarySoft, borderLeft: `3px solid ${COLORS.primary}` }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: COLORS.primary, display: 'block', mb: 0.25 }}>
            LLM summary
          </Typography>
          <Typography variant="body2">{article.summary}</Typography>
        </Box>
      )}
      <Typography
        component="div"
        className="article-body"
        sx={{ mt: 2, whiteSpace: 'pre-wrap', lineHeight: 1.75, fontSize: '0.9375rem', maxWidth: '75ch' }}
      >
        {body}
      </Typography>
    </Panel>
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

  const barSx = {
    position: 'sticky',
    bottom: 16,
    mt: 3,
    mr: { xs: 9, md: 10 },
    p: 1.5,
    px: 2,
    borderRadius: 3,
    border: `1px solid ${COLORS.line}`,
    boxShadow: `0 16px 40px -20px ${COLORS.shadow}`,
    zIndex: 10,
  } as const

  if (available.length === 0) {
    return escalated ? (
      <Paper className="action-bar" sx={barSx}>
        <Typography variant="body2" color="text.secondary">
          Escalated events are decided by an administrator.
        </Typography>
      </Paper>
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
    <Paper className="action-bar" sx={barSx}>
      {choice ? (
        <Stack className="action-prompt" direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' } }}>
          <TextField
            autoFocus
            multiline
            rows={2}
            fullWidth
            value={text}
            placeholder={PROMPTS[choice].placeholder}
            onChange={(e) => setText(e.target.value)}
          />
          <Stack direction="row" spacing={1} sx={{ flex: 'none' }}>
            <Button
              variant="contained"
              color={DECISION_STYLE[choice].color === 'primary' ? 'primary' : DECISION_STYLE[choice].color}
              startIcon={DECISION_STYLE[choice].icon}
              disabled={decide.isPending || (PROMPTS[choice].required && !text.trim())}
              onClick={() => run(choice)}
              sx={choice === 'escalate' ? { bgcolor: COLORS.violet, color: 'primary.contrastText', '&:hover': { bgcolor: COLORS.violetInk } } : undefined}
            >
              {PROMPTS[choice].label}
            </Button>
            <Button onClick={() => setChoice(null)}>Cancel</Button>
          </Stack>
        </Stack>
      ) : (
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
          {available.map((decision) => {
            const style = DECISION_STYLE[decision]
            return (
              <Button
                key={decision}
                variant={style.variant}
                color={style.color}
                startIcon={style.icon}
                disabled={dirty || decide.isPending || (decision === 'approve' && !event.disease)}
                title={decision === 'approve' && !event.disease ? 'Pick the disease first' : undefined}
                onClick={() => (decision === 'approve' ? run('approve') : setChoice(decision))}
                sx={style.sx}
                size="large"
              >
                {decision === 'approve' ? 'Approve and next' : PROMPTS[decision].label}
              </Button>
            )
          })}
          {dirty && (
            <Typography variant="body2" sx={{ color: COLORS.accentInk, fontWeight: 600 }}>
              Save or undo your changes first.
            </Typography>
          )}
        </Stack>
      )}
      {decide.error && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {decide.error.message}
        </Typography>
      )}
    </Paper>
  )
}

function History({ id }: { id: number }) {
  const { data: entries, isPending } = useAudit(id)
  if (isPending) return <Loading />
  return (
    <Panel>
      <Box component="ol" className="history" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {entries?.map((entry, i) => (
          <Box
            component="li"
            key={entry.id}
            sx={{
              position: 'relative',
              pl: 4,
              pb: i === entries.length - 1 ? 0 : 3,
              '&::before': {
                content: '""',
                position: 'absolute',
                left: 7,
                top: 6,
                width: 12,
                height: 12,
                borderRadius: '50%',
                bgcolor: COLORS.surface,
                border: `3px solid ${COLORS.primary}`,
              },
              '&::after':
                i === entries.length - 1
                  ? undefined
                  : { content: '""', position: 'absolute', left: 12, top: 22, bottom: 0, width: 2, bgcolor: COLORS.line },
            }}
          >
            <Typography variant="body2">
              <strong>{entry.action_label}</strong> by {entry.actor || 'the system'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {formatDateTime(entry.created_at)}
            </Typography>
            {entry.note && (
              <Typography variant="body2" sx={{ mt: 0.75, fontStyle: 'italic', color: 'text.secondary' }}>
                “{entry.note}”
              </Typography>
            )}
            {Object.keys(entry.changes).length > 0 && (
              <Box
                component="table"
                className="changes"
                sx={{
                  mt: 1,
                  borderCollapse: 'collapse',
                  fontSize: '0.8125rem',
                  '& th': { textAlign: 'left', fontWeight: 600, color: 'text.secondary', pr: 2, py: 0.25 },
                  '& td': { pr: 1.5, py: 0.25 },
                  '& .before': { textDecoration: 'line-through', color: 'text.secondary' },
                }}
              >
                <tbody>
                  {Object.entries(entry.changes).map(([field, change]) => {
                    const [before, after] = change as [unknown, unknown]
                    return (
                      <tr key={field}>
                        <th>{field}</th>
                        <td className="before">{show(before)}</td>
                        <td aria-hidden>→</td>
                        <td>{show(after)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </Box>
            )}
          </Box>
        ))}
      </Box>
    </Panel>
  )
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.join(', ') || '—'
  return String(value)
}
