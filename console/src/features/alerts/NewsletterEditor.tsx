import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { formatDate, formatDateTime } from '../../shared/format.ts'
import { MultiSelect } from '../../shared/MultiSelect.tsx'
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
    <section>
      <div className="page-head">
        <h1>Newsletters</h1>
        <span className="spacer" />
        <button
          type="button"
          className="button"
          disabled={create.isPending}
          onClick={() =>
            create.mutate(
              { period_start: isoDaysAgo(30), period_end: isoDaysAgo(1), diseases: [] },
              { onSuccess: (draft) => navigate(`/moderation/newsletters/${draft.id}`) },
            )
          }
        >
          New newsletter
        </button>
      </div>
      <p className="muted">
        Scheduled newsletters appear here as drafts, for you to add your analysis before sending. The schedule and the
        diseases covered are set in Django admin.
      </p>
      {data && data.results.length === 0 && <p className="empty">No newsletters yet.</p>}
      {data && data.results.length > 0 && (
        <table className="data">
          <thead>
            <tr>
              <th>Newsletter</th>
              <th>Period</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link to={`/moderation/newsletters/${item.id}`}>{item.title}</Link>
                </td>
                <td>
                  {formatDate(item.period_start)} to {formatDate(item.period_end)}
                </td>
                <td>
                  {item.status === 'sent' ? `Sent ${formatDateTime(item.sent_at)} to ${item.recipients}` : 'Draft'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

export function NewsletterEditorPage() {
  const id = Number(useParams().id)
  const { data, isPending } = useDraft(id)
  if (isPending || !data) return <p className="muted">Loading…</p>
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
    <section>
      <Link to="/moderation/newsletters" className="back">
        ← Newsletters
      </Link>
      <div className="review-columns">
        <form className="panel event-form" onSubmit={save}>
          <fieldset disabled={sent}>
            <legend>{sent ? `Sent ${formatDateTime(draft.sent_at)} to ${draft.recipients} subscribers` : 'Draft'}</legend>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="nl-title">Title</label>
              <input id="nl-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="nl-start">From</label>
              <input
                id="nl-start"
                type="date"
                value={form.period_start}
                onChange={(e) => setForm({ ...form, period_start: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="nl-end">To</label>
              <input
                id="nl-end"
                type="date"
                value={form.period_end}
                onChange={(e) => setForm({ ...form, period_end: e.target.value })}
              />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>Diseases</label>
              <MultiSelect
                label="Diseases"
                options={(options?.diseases ?? []).map((d) => ({ value: d, label: d }))}
                selected={form.diseases ?? []}
                onChange={(diseases) => setForm({ ...form, diseases })}
              />
            </div>
            <div className="field">
              <label htmlFor="nl-intro">Your analysis (Markdown: **bold**, lists, links)</label>
              <textarea
                id="nl-intro"
                rows={12}
                value={form.introduction}
                onChange={(e) => setForm({ ...form, introduction: e.target.value })}
              />
            </div>
          </fieldset>
          {!sent && (
            <div className="form-actions">
              <button type="submit" className="button" disabled={!changed || update.isPending}>
                Save and refresh preview
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => remove.mutate(draft.id, { onSuccess: () => navigate('/moderation/newsletters') })}
              >
                Delete draft
              </button>
            </div>
          )}
          {update.error && <p className="error">{update.error.message}</p>}
          {!sent && (
            <div className="action-bar">
              {confirming ? (
                <>
                  <span>Send to every newsletter subscriber now?</span>
                  <button type="button" className="button approve" onClick={() => sendNow.mutate()} disabled={sendNow.isPending}>
                    Yes, send
                  </button>
                  <button type="button" className="button secondary" onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="button approve" disabled={changed} onClick={() => setConfirming(true)}>
                  Send newsletter
                </button>
              )}
              {changed && <span className="muted">Save your changes first.</span>}
              {sendNow.error && <span className="error">{sendNow.error.message}</span>}
            </div>
          )}
        </form>
        <div className="panel">
          <h2>Preview</h2>
          {preview ? <div dangerouslySetInnerHTML={{ __html: preview.html }} /> : <p className="muted">Loading…</p>}
        </div>
      </div>
    </section>
  )
}
