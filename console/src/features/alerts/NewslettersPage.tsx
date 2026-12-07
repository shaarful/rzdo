import Link from '@mui/material/Link'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Paper from '@mui/material/Paper'
import { Link as RouterLink, useParams } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { Empty, ErrorMessage, Loading, Page, PageHeader } from '../../shared/ui.tsx'
import { emailSheet } from '../../theme.ts'
import { useNewsletter, useNewsletterArchive } from './api.ts'

/** The archive of sent newsletters (FR-21), and the "read online" page of each. */
export function NewslettersPage() {
  const { data, isPending } = useNewsletterArchive()
  return (
    <Page width="narrow">
      <PageHeader
        title="Newsletters"
        subtitle={
          <>
            Periodic situation summaries.{' '}
            <Link component={RouterLink} to="/account" sx={{ fontWeight: 600 }}>
              Subscribe by email
            </Link>
            .
          </>
        }
      />
      {isPending && <Loading />}
      {data && data.results.length === 0 && <Empty>No newsletters have been sent yet.</Empty>}
      {data && data.results.length > 0 && (
        <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
          <List disablePadding>
            {data.results.map((item, i) => (
              <ListItemButton
                key={item.id}
                component={RouterLink}
                to={`/newsletters/${item.id}`}
                divider={i < data.results.length - 1}
                sx={{ py: 1.5 }}
              >
                <ListItemText
                  primary={item.title}
                  secondary={`Sent ${formatDate(item.sent_at)}`}
                  slotProps={{ primary: { sx: { fontWeight: 650 } } }}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>
      )}
    </Page>
  )
}

export function NewsletterPage() {
  const id = Number(useParams().id)
  const { data, error, isPending } = useNewsletter(id)
  return (
    <Page width="narrow">
      {isPending && <Loading />}
      {error && <ErrorMessage>This newsletter is not available.</ErrorMessage>}
      {data && (
        <article>
          <PageHeader back={{ to: '/newsletters', label: 'Newsletters' }} title={data.title} />
          {/* Built on the server: Django-escaped template plus sanitised Markdown. */}
          <Paper variant="outlined" className="panel" sx={{ p: { xs: 2, md: 3 }, ...emailSheet }} dangerouslySetInnerHTML={{ __html: data.html }} />
        </article>
      )}
    </Page>
  )
}
