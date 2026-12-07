import KeyRounded from '@mui/icons-material/KeyRounded'
import LockResetRounded from '@mui/icons-material/LockResetRounded'
import MailOutlineRounded from '@mui/icons-material/MailOutlineRounded'
import MarkEmailReadOutlined from '@mui/icons-material/MarkEmailReadOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Collapse from '@mui/material/Collapse'
import FormControlLabel from '@mui/material/FormControlLabel'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import type { ReactElement } from 'react'
import { useState } from 'react'

import { MultiSelect } from '../../shared/MultiSelect.tsx'
import { Empty, Loading, Page, PageHeader, Panel } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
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

  if (isPending) {
    return (
      <Page width="narrow">
        <Loading />
      </Page>
    )
  }
  if (!me?.authenticated) {
    return (
      <Page width="narrow">
        <PageHeader title="Email alerts" />
        <Empty
          action={
            <Button variant="contained" href={signInUrl()} startIcon={<MarkEmailReadOutlined />}>
              Sign in or create an account
            </Button>
          }
        >
          Sign in to receive the Daily Digest of newly approved events and the newsletter.
        </Empty>
      </Page>
    )
  }
  return (
    <Page width="narrow">
      <PageHeader title="Your account" subtitle={`Signed in as ${me.email}, with the ${me.role} role.`} />
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mb: 3 }}>
        <Button size="small" variant="outlined" href="/accounts/password/change/" startIcon={<LockResetRounded />}>
          Change password
        </Button>
        <Button size="small" variant="outlined" href="/accounts/email/" startIcon={<MailOutlineRounded />}>
          Email addresses
        </Button>
        <Button size="small" variant="outlined" href="/accounts/2fa/" startIcon={<KeyRounded />}>
          Two-factor sign-in
        </Button>
      </Stack>
      <Stack spacing={3}>
        {subscription ? (
          <Preferences key={subscription.updated_at} subscription={subscription} save={save} />
        ) : (
          <Loading />
        )}
        <PartnerAccess />
      </Stack>
    </Page>
  )
}

function Option({ title, description, control }: { title: string; description: string; control: ReactElement }) {
  return (
    <FormControlLabel
      control={control}
      labelPlacement="start"
      sx={{ m: 0, width: '100%', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2 }}
      label={
        <Box>
          <Typography sx={{ fontWeight: 650 }}>{title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        </Box>
      }
    />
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
    <Panel
      component="form"
      title="Email alerts"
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
      <Stack spacing={2.5}>
        <Box>
          <Option
            title="Daily Digest"
            description="Newly approved events, each with a short summary and the source link. Sent once a day when there is something new."
            control={
              <Switch
                checked={draft.digest_enabled}
                onChange={(e) => setDraft({ ...draft, digest_enabled: e.target.checked })}
              />
            }
          />
          <Collapse in={draft.digest_enabled}>
            <Box sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: COLORS.surfaceAlt, border: `1px solid ${COLORS.line}` }}>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Only send events about:
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <MultiSelect
                  label="Diseases"
                  options={(options?.diseases ?? []).map((d) => ({ value: d, label: d }))}
                  selected={draft.diseases ?? []}
                  onChange={(diseases) => setDraft({ ...draft, diseases })}
                  sx={{ flex: 1, maxWidth: 'none' }}
                />
                <MultiSelect
                  label="Countries"
                  options={(options?.countries ?? []).map((c) => ({ value: c, label: c }))}
                  selected={draft.countries ?? []}
                  onChange={(countries) => setDraft({ ...draft, countries })}
                  sx={{ flex: 1, maxWidth: 'none' }}
                />
              </Stack>
            </Box>
          </Collapse>
        </Box>
        <Option
          title="Newsletter"
          description="A periodic situation summary with charts and analysis by the observatory's epidemiologists."
          control={
            <Switch
              checked={draft.newsletter_enabled}
              onChange={(e) => setDraft({ ...draft, newsletter_enabled: e.target.checked })}
            />
          }
        />
      </Stack>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mt: 3, pt: 2, borderTop: `1px solid ${COLORS.line}` }}>
        <Button type="submit" variant="contained" disabled={!changed || save.isPending}>
          Save preferences
        </Button>
        {save.isSuccess && !changed && (
          <Typography variant="body2" sx={{ color: COLORS.green, fontWeight: 600 }}>
            Saved.
          </Typography>
        )}
        {save.error && (
          <Typography variant="body2" color="error">
            {save.error.message}
          </Typography>
        )}
      </Stack>
    </Panel>
  )
}
