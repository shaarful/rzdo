import Button from '@mui/material/Button'
import { Link as RouterLink } from 'react-router'

import { Empty, Page, PageHeader } from './ui.tsx'

export function NotFoundPage() {
  return (
    <Page width="narrow">
      <PageHeader title="Page not found" />
      <Empty
        action={
          <Button component={RouterLink} to="/" variant="contained">
            Go to the dashboard
          </Button>
        }
      >
        This address does not lead to a page. It may have moved, or the link may be mistyped.
      </Empty>
    </Page>
  )
}
