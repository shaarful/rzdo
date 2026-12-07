import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useMutation } from '@tanstack/react-query'
import { Link as RouterLink, useSearchParams } from 'react-router'

import { ErrorMessage, Page, PageHeader, Panel } from '../../shared/ui.tsx'
import { unsubscribe } from './api.ts'

const NAMES: Record<string, string> = { digest: 'the Daily Digest', newsletter: 'the newsletter', all: 'all emails' }

/** The link at the bottom of every alert email. Works without signing in. */
export function UnsubscribePage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const list = params.get('list') ?? 'all'
  const action = useMutation({ mutationFn: () => unsubscribe(token, list) })

  return (
    <Page width="narrow">
      <PageHeader title="Unsubscribe" />
      <Panel>
        {action.isSuccess ? (
          <Stack spacing={1}>
            <Typography>
              {action.data.email} will no longer receive {NAMES[list] ?? 'these emails'}.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              <Link component={RouterLink} to="/account">
                Change your preferences
              </Link>{' '}
              at any time.
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
            <Typography>Stop receiving {NAMES[list] ?? 'these emails'} from RZDO-EWS?</Typography>
            <Button variant="contained" disabled={!token || action.isPending} onClick={() => action.mutate()}>
              Unsubscribe
            </Button>
            {action.error && <ErrorMessage>{action.error.message}</ErrorMessage>}
          </Stack>
        )}
      </Panel>
    </Page>
  )
}
