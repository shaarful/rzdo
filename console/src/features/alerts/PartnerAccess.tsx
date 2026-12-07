import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError, api, send } from '../../api/client.ts'
import type { components } from '../../api/schema'
import { formatDateTime } from '../../shared/format.ts'
import { Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'

type Access = components['schemas']['Access']

const STATUS: Record<string, string> = {
  requested: 'Waiting for an administrator to approve it.',
  approved: 'Approved.',
  rejected: 'Not approved.',
  revoked: 'Revoked.',
}

const SEVERITY: Record<string, 'info' | 'success' | 'warning'> = {
  requested: 'info',
  approved: 'success',
  rejected: 'warning',
  revoked: 'warning',
}

const codeSx = { fontSize: '0.8125rem', bgcolor: COLORS.sunken, px: 0.5, borderRadius: 1 }

/** Approval-based API and RSS access for partner organisations. */
export function PartnerAccess() {
  const client = useQueryClient()
  const { data: access, error, isPending } = useQuery({
    queryKey: ['partners', 'access'],
    queryFn: () => api<Access>('/partners/access/'),
    retry: false,
  })
  const none = error instanceof ApiError && error.status === 404
  const [form, setForm] = useState({ organisation: '', purpose: '' })
  const [key, setKey] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const request = useMutation({
    mutationFn: () => send<Access>('PUT', '/partners/access/', form),
    onSuccess: (data) => client.setQueryData(['partners', 'access'], data),
  })
  const createKey = useMutation({
    mutationFn: () => send<{ key: string }>('POST', '/partners/access/key/'),
    onSuccess: (data) => {
      setKey(data.key)
      void client.invalidateQueries({ queryKey: ['partners'] })
    },
  })

  if (isPending) return null
  return (
    <Panel title="Partner data access">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: '65ch' }}>
        Organisations can read approved events from their own systems through a JSON API and an RSS feed. Access is
        granted by an administrator.
      </Typography>
      {none || access?.status === 'rejected' || access?.status === 'revoked' ? (
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            request.mutate()
          }}
        >
          {access && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {STATUS[access.status]} You can ask again.
            </Alert>
          )}
          <Stack spacing={2}>
            <TextField
              required
              label="Organisation"
              value={form.organisation}
              onChange={(e) => setForm({ ...form, organisation: e.target.value })}
            />
            <TextField
              required
              multiline
              rows={2}
              label="Purpose"
              helperText="What the data will be used for."
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
            />
            <Box>
              <Button type="submit" variant="contained" disabled={request.isPending}>
                Request access
              </Button>
            </Box>
          </Stack>
          {request.error && (
            <Typography variant="body2" color="error" sx={{ mt: 1 }}>
              {request.error.message}
            </Typography>
          )}
        </Box>
      ) : access ? (
        <Stack spacing={2}>
          <Alert severity={SEVERITY[access.status] ?? 'info'}>
            <strong>{access.organisation}</strong>: {STATUS[access.status]}
          </Alert>
          {access.status === 'approved' && (
            <>
              {access.key_prefix && (
                <Typography variant="body2" color="text.secondary">
                  Current key starts with{' '}
                  <Box component="code" sx={codeSx}>
                    {access.key_prefix}
                  </Box>
                  , created {formatDateTime(access.key_created_at)}
                  {access.last_used_at && `, last used ${formatDateTime(access.last_used_at)}`}.
                </Typography>
              )}
              {key ? (
                <Alert severity="warning" variant="outlined">
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    Your key. Copy it now: it will not be shown again.
                  </Typography>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Box
                      component="code"
                      className="secret"
                      sx={{ ...codeSx, fontSize: '0.875rem', px: 1, py: 0.5, wordBreak: 'break-all' }}
                    >
                      {key}
                    </Box>
                    <Tooltip title={copied ? 'Copied' : 'Copy'}>
                      <IconButton
                        size="small"
                        aria-label="Copy the key"
                        onClick={() => {
                          void navigator.clipboard.writeText(key).then(() => setCopied(true))
                        }}
                      >
                        <ContentCopyRounded fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Alert>
              ) : (
                <Box>
                  <Button variant="contained" onClick={() => createKey.mutate()} disabled={createKey.isPending}>
                    {access.key_prefix ? 'Replace the key' : 'Create a key'}
                  </Button>
                </Box>
              )}
              <Typography variant="body2" color="text.secondary">
                JSON:{' '}
                <Box component="code" sx={codeSx}>
                  GET /api/v1/partners/events/
                </Box>{' '}
                with the header{' '}
                <Box component="code" sx={codeSx}>
                  Authorization: Api-Key &lt;key&gt;
                </Box>
                , filtered like the dashboard plus{' '}
                <Box component="code" sx={codeSx}>
                  updated_since
                </Box>
                . RSS:{' '}
                <Box component="code" sx={codeSx}>
                  /api/v1/partners/events.rss?key=&lt;key&gt;
                </Box>
                .
              </Typography>
            </>
          )}
        </Stack>
      ) : null}
    </Panel>
  )
}
