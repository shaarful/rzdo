import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError, api, send } from '../../api/client.ts'
import type { components } from '../../api/schema'
import { formatDateTime } from '../../shared/format.ts'

type Access = components['schemas']['Access']

const STATUS: Record<string, string> = {
  requested: 'Waiting for an administrator to approve it.',
  approved: 'Approved.',
  rejected: 'Not approved.',
  revoked: 'Revoked.',
}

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
    <div className="panel">
      <h2>Partner data access</h2>
      <p className="muted small">
        Organisations can read approved events from their own systems through a JSON API and an RSS feed. Access is
        granted by an administrator.
      </p>
      {none || access?.status === 'rejected' || access?.status === 'revoked' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            request.mutate()
          }}
        >
          {access && <p>{STATUS[access.status]}</p>}
          <div className="field-row">
            <span>Organisation</span>
            <input
              required
              value={form.organisation}
              onChange={(e) => setForm({ ...form, organisation: e.target.value })}
            />
          </div>
          <div className="field-row">
            <span>Purpose</span>
            <textarea
              required
              rows={2}
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
            />
          </div>
          <button type="submit" className="button" disabled={request.isPending}>
            Request access
          </button>
          {request.error && <p className="error">{request.error.message}</p>}
        </form>
      ) : access ? (
        <>
          <p>
            <strong>{access.organisation}</strong>: {STATUS[access.status]}
          </p>
          {access.status === 'approved' && (
            <>
              {access.key_prefix && (
                <p className="muted small">
                  Current key starts with <code>{access.key_prefix}</code>, created {formatDateTime(access.key_created_at)}
                  {access.last_used_at && `, last used ${formatDateTime(access.last_used_at)}`}.
                </p>
              )}
              {key ? (
                <div className="summary-box">
                  <div>Your key. Copy it now: it will not be shown again.</div>
                  <code className="secret">{key}</code>
                </div>
              ) : (
                <button type="button" className="button" onClick={() => createKey.mutate()} disabled={createKey.isPending}>
                  {access.key_prefix ? 'Replace the key' : 'Create a key'}
                </button>
              )}
              <p className="small">
                JSON: <code>GET /api/v1/partners/events/</code> with the header <code>Authorization: Api-Key &lt;key&gt;</code>
                , filtered like the dashboard plus <code>updated_since</code>. RSS:{' '}
                <code>/api/v1/partners/events.rss?key=&lt;key&gt;</code>.
              </p>
            </>
          )}
        </>
      ) : null}
    </div>
  )
}
