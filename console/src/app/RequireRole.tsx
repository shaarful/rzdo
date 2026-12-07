import Button from '@mui/material/Button'
import type { ReactNode } from 'react'
import { Link as RouterLink } from 'react-router'

import { type Role, hasRole, signInUrl, useMe } from '../features/auth/useMe.ts'
import { Empty, Loading, Page } from '../shared/ui.tsx'

/** Shows the page only to users with this role (or a higher one). The API checks again. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { data: me, isPending } = useMe()

  if (isPending) {
    return (
      <Page>
        <Loading />
      </Page>
    )
  }
  if (!me?.authenticated) {
    // Sign-in is Django's page; it sends the user back here afterwards.
    window.location.assign(signInUrl())
    return null
  }
  if (!hasRole(me, role)) {
    return (
      <Page width="narrow">
        <Empty
          action={
            <Button component={RouterLink} to="/" variant="outlined">
              Go to the dashboard
            </Button>
          }
        >
          You do not have access to this page.
        </Empty>
      </Page>
    )
  }
  return children
}
