import { useState } from 'react'

import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { signInUrl, useMe } from '../auth/useMe.ts'
import { useFilterOptions } from '../dashboard/api.ts'
import { type Subscription, useSaveSubscription, useSubscription } from './api.ts'
import { PartnerAccess } from './PartnerAccess.tsx'

/** Alert subscription and notification preferences (FR-20, FR-21). */
export function AccountPage() {
  const { data: me, isPending } = useMe()
  const { data: subscription } = useSubscription(Boolean(me?.authenticated))
  // Kept here: saving re-creates the form below (its key changes), which must not lose the
  // "Saved." confirmation.
  const save = useSaveSubscription()

  if (isPending) return <p className="muted">Loading…</p>
  if (!me?.authenticated) {
    return (
      <section className="narrow">
        <h1>Email alerts</h1>
        <p>Sign in to receive the Daily Digest and the newsletter.</p>
        <a className="button" href={signInUrl()}>
          Sign in or create an account
        </a>
      </section>
    )
  }
  return (
    <section className="narrow">
      <h1>Your account</h1>
      <p className="muted">
        Signed in as {me.email} ({me.role}). <a href="/accounts/password/change/">Change password</a> ·{' '}
        <a href="/accounts/email/">Email addresses</a> · <a href="/accounts/2fa/">Two-factor sign-in</a>
      </p>
      {subscription ? (
        <Preferences key={subscription.updated_at} subscription={subscription} save={save} />
      ) : (
        <p className="muted">Loading…</p>
      )}
      <PartnerAccess />
    </section>
  )
}

function Preferences({
  subscription,
  save,
}: {
  subscription: Subscription
  save: ReturnType<typeof useSaveSubscription>
}) {
  const { data: options } = useFilterOptions()
  const [draft, setDraft] = useState(subscription)
  const changed = JSON.stringify(draft) !== JSON.stringify(subscription)

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({
          digest_enabled: draft.digest_enabled,
          newsletter_enabled: draft.newsletter_enabled,
          diseases: draft.diseases,
          countries: draft.countries,
        })
      }}
    >
      <h2>Email alerts</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.digest_enabled}
          onChange={(e) => setDraft({ ...draft, digest_enabled: e.target.checked })}
        />
        <span>
          <strong>Daily Digest</strong>
          <span className="muted small">
            {' '}
            Newly approved events, each with a short summary and the source link. Sent once a day when there is something
            new.
          </span>
        </span>
      </label>
      <div className="indent">
        <div className="field-row">
          <span>Diseases</span>
          <MultiSelect
            label="Diseases"
            options={(options?.diseases ?? []).map((d) => ({ value: d, label: d }))}
            selected={draft.diseases ?? []}
            onChange={(diseases) => setDraft({ ...draft, diseases })}
          />
        </div>
        <div className="field-row">
          <span>Countries</span>
          <MultiSelect
            label="Countries"
            options={(options?.countries ?? []).map((c) => ({ value: c, label: c }))}
            selected={draft.countries ?? []}
            onChange={(countries) => setDraft({ ...draft, countries })}
          />
        </div>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.newsletter_enabled}
          onChange={(e) => setDraft({ ...draft, newsletter_enabled: e.target.checked })}
        />
        <span>
          <strong>Newsletter</strong>
          <span className="muted small"> A periodic situation summary with charts and analysis.</span>
        </span>
      </label>
      <div className="form-actions">
        <button type="submit" className="button" disabled={!changed || save.isPending}>
          Save preferences
        </button>
        {save.isSuccess && !changed && <span className="muted">Saved.</span>}
        {save.error && <span className="error">{save.error.message}</span>}
      </div>
    </form>
  )
}
