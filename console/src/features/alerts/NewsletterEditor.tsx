import AddRounded from '@mui/icons-material/AddRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import SendRounded from '@mui/icons-material/SendRounded'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Grid from '@mui/material/Grid'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { type FormEvent, useState } from 'react'
import { Link as RouterLink, useNavigate, useParams } from 'react-router'

import { formatDate, formatDateTime } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { DateField, Empty, Loading, Page, PageHeader, Panel } from '../../shared/ui.tsx'
import { COLORS, emailSheet } from '../../theme.ts'
import { useFilterOptions } from '../dashboard/api.ts'
import {
  type NewsletterDraft,
  useCreateDraft,
  useDeleteDraft,
  useDraft,
  useDrafts,
  usePreview,
  useSendNewsletter,
  useUpdateDraft,
} from './api.ts'

function isoDaysAgo(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

/** FR-21: moderators write the newsletter's analysis; the figures and charts are added for them. */
export function NewsletterListPage() {
  const { data } = useDrafts()
  const create = useCreateDraft()
  const navigate = useNavigate()

  return (
    <Page>
      <PageHeader
        title="Newsletters"
        subtitle="Scheduled newsletters appear here as drafts, for you to add your analysis before sending. The schedule and the diseases covered are set in Django admin."
        actions={
          <Button
            variant="contained"
            startIcon={<AddRounded />}
            disabled={create.isPending}
            onClick={() =>
              create.mutate(
                { period_start: isoDaysAgo(30), period_end: isoDaysAgo(1), diseases: [] },
                { onSuccess: (draft) => navigate(`/moderation/newsletters/${draft.id}`) },
              )
            }
          >
            New newsletter
          </Button>
        }
      />
      {!data && <Loading />}
      {data && data.results.length === 0 && <Empty>No newsletters yet. Start one with New newsletter.</Empty>}
      {data && data.results.length > 0 && (
        <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
          <Table className="data">
            <TableHead>
              <TableRow>
                <TableCell>Newsletter</TableCell>
                <TableCell>Period</TableCell>
                <TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.results.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell>
                    <Link component={RouterLink} to={`/moderation/newsletters/${item.id}`} sx={{ fontWeight: 650 }}>
                      {item.title}
                    </Link>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {formatDate(item.period_start)} to {formatDate(item.period_end)}
                  </TableCell>
                  <TableCell>
                    {item.status === 'sent' ? (
                      <Typography variant="body2" color="text.secondary">
                        Sent {formatDateTime(item.sent_at)} to {item.recipients}
                      </Typography>
                    ) : (
                      <Chip size="small" label="Draft" sx={{ bgcolor: COLORS.accentSoft, color: COLORS.accentInk }} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}
    </Page>
  )
}

export function NewsletterEditorPage() {
  const id = Number(useParams().id)
  const { data, isPending } = useDraft(id)
  if (isPending || !data) {
    return (
      <Page>
        <Loading />
      </Page>
    )
  }
  return <Editor key={data.updated_at} draft={data} />
}

function Editor({ draft }: { draft: NewsletterDraft }) {
  const navigate = useNavigate()
  const { data: options } = useFilterOptions()
  const [form, setForm] = useState(draft)
  const [confirming, setConfirming] = useState(false)
  const update = useUpdateDraft(draft.id)
  const sendNow = useSendNewsletter(draft.id)
  const remove = useDeleteDraft()
  const { data: preview } = usePreview(draft.id, draft.updated_at)
  const sent = draft.status === 'sent'
  const changed = ['title', 'period_start', 'period_end', 'introduction', 'diseases'].some(
    (key) => JSON.stringify(form[key as keyof NewsletterDraft]) !== JSON.stringify(draft[key as keyof NewsletterDraft]),
  )

  function save(e: FormEvent) {
    e.preventDefault()
    update.mutate({
      title: form.title,
      period_start: form.period_start,
      period_end: form.period_end,
      diseases: form.diseases,
      introduction: form.introduction,
    })
  }

  return (
    <Page>
      <PageHeader
        back={{ to: '/moderation/newsletters', label: 'Newsletters' }}
        title={sent ? 'Sent newsletter' : 'Write the newsletter'}
        subtitle={
          sent
            ? `Sent ${formatDateTime(draft.sent_at)} to ${draft.recipients} subscribers`
            : 'Write your analysis on the left. The key figures, charts and disease background are added for you; the preview shows the email as subscribers will see it.'
        }
      />
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, lg: 5 }}>
          <Panel component="form" onSubmit={save} className="event-form">
            <Stack spacing={2}>
              <TextField
                id="nl-title"
                label="Title"
                value={form.title}
                disabled={sent}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                fullWidth
              />
              <Stack direction="row" spacing={1.5}>
                <DateField
                  id="nl-start"
                  label="From"
                  value={form.period_start}
                  disabled={sent}
                  onChange={(period_start) => setForm({ ...form, period_start })}
                  sx={{ flex: 1, width: 'auto' }}
                />
                <DateField
                  id="nl-end"
                  label="To"
                  value={form.period_end}
                  disabled={sent}
                  onChange={(period_end) => setForm({ ...form, period_end })}
                  sx={{ flex: 1, width: 'auto' }}
                />
              </Stack>
              <MultiSelect
                label="Diseases"
                options={(options?.diseases ?? []).map((d) => ({ value: d, label: d }))}
                selected={form.diseases ?? []}
                onChange={(diseases) => setForm({ ...form, diseases })}
                disabled={sent}
                sx={{ maxWidth: 'none' }}
              />
              <TextField
                id="nl-intro"
                label="Your analysis"
                helperText="Markdown: **bold**, lists and links."
                multiline
                rows={14}
                value={form.introduction}
                disabled={sent}
                onChange={(e) => setForm({ ...form, introduction: e.target.value })}
                fullWidth
              />
            </Stack>
            {!sent && (
              <Stack direction="row" spacing={1} sx={{ mt: 2.5, flexWrap: 'wrap', rowGap: 1 }}>
                <Button type="submit" variant="contained" disabled={!changed || update.isPending}>
                  Save and refresh preview
                </Button>
                <Button
                  color="error"
                  startIcon={<DeleteOutlineRounded />}
                  onClick={() => remove.mutate(draft.id, { onSuccess: () => navigate('/moderation/newsletters') })}
                >
                  Delete draft
                </Button>
              </Stack>
            )}
            {update.error && (
              <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                {update.error.message}
              </Typography>
            )}
            {!sent && (
              <Box sx={{ mt: 2.5, pt: 2.5, borderTop: `1px solid ${COLORS.line}` }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
                  <Button
                    variant="contained"
                    color="success"
                    size="large"
                    startIcon={<SendRounded />}
                    disabled={changed}
                    onClick={() => setConfirming(true)}
                  >
                    Send newsletter
                  </Button>
                  {changed && (
                    <Typography variant="body2" sx={{ color: COLORS.accentInk, fontWeight: 600 }}>
                      Save your changes first.
                    </Typography>
                  )}
                </Stack>
                {sendNow.error && (
                  <Alert severity="error" sx={{ mt: 1.5 }}>
                    {sendNow.error.message}
                  </Alert>
                )}
              </Box>
            )}
          </Panel>
        </Grid>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Panel title="Preview" sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}>
            {preview ? (
              <Box
                sx={{ border: `1px solid ${COLORS.line}`, borderRadius: 2, p: 2, overflowX: 'auto', ...emailSheet }}
                dangerouslySetInnerHTML={{ __html: preview.html }}
              />
            ) : (
              <Loading />
            )}
          </Panel>
        </Grid>
      </Grid>

      <Dialog open={confirming} onClose={() => setConfirming(false)}>
        <DialogTitle>Send the newsletter now?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            It goes to every newsletter subscriber at once, and cannot be recalled. Check the preview first.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirming(false)}>Cancel</Button>
          <Button
            variant="contained"
            color="success"
            startIcon={<SendRounded />}
            disabled={sendNow.isPending}
            onClick={() => sendNow.mutate(undefined, { onSettled: () => setConfirming(false) })}
          >
            Yes, send
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  )
}
