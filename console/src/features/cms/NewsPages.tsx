import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { Empty, ErrorMessage, Loading, Page, PageHeader, Prose } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { useNews, useNewsList } from './api.ts'

function KindChip({ kind }: { kind: string }) {
  const status = kind === 'status'
  return (
    <Chip
      size="small"
      label={status ? 'System status' : 'News'}
      sx={{ bgcolor: status ? COLORS.accentSoft : COLORS.primarySoft, color: status ? COLORS.accentInk : COLORS.primaryDark }}
    />
  )
}

export function NewsListPage() {
  const [archived, setArchived] = useState(false)
  const { data, isPending } = useNewsList(archived)
  return (
    <Page width="narrow">
      <PageHeader title="News and updates" subtitle="Announcements about the observatory and the state of the system." />
      <Tabs value={archived ? 1 : 0} onChange={(_, v: number) => setArchived(v === 1)} sx={{ mb: 2, borderBottom: `1px solid ${COLORS.line}` }}>
        <Tab label="Current" />
        <Tab label="Archive" />
      </Tabs>
      {isPending && <Loading />}
      {data && data.results.length === 0 && <Empty>Nothing here yet.</Empty>}
      <Stack spacing={1.5}>
        {data?.results.map((item) => (
          <Paper key={item.id} variant="outlined" sx={{ p: 2.5 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75 }}>
              <KindChip kind={item.kind} />
              <Typography variant="caption" color="text.secondary">
                {formatDate(item.published_at)}
              </Typography>
            </Stack>
            <Link component={RouterLink} to={`/news/${item.slug}`} variant="h2" sx={{ display: 'block', color: 'text.primary' }}>
              {item.title}
            </Link>
            {item.summary && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {item.summary}
              </Typography>
            )}
          </Paper>
        ))}
      </Stack>
    </Page>
  )
}

export function NewsPage() {
  const slug = useParams().slug ?? ''
  const { data, isPending, error } = useNews(slug)
  return (
    <Page width="narrow">
      {isPending && <Loading />}
      {error && <ErrorMessage>This article is not available. It may have been removed.</ErrorMessage>}
      {data && (
        <Box component="article">
          <PageHeader
            back={{ to: '/news', label: 'News' }}
            title={data.title}
            subtitle={
              <Stack direction="row" spacing={1} component="span" sx={{ alignItems: 'center' }}>
                <KindChip kind={data.kind} />
                <span>
                  {data.status === 'archived' ? 'Archived. ' : ''}
                  {formatDate(data.published_at)}
                </span>
              </Stack>
            }
          />
          {data.image_url && (
            <Box
              component="img"
              src={data.image_url}
              alt={data.image_alt}
              sx={{ width: '100%', borderRadius: 3, mb: 3, display: 'block' }}
            />
          )}
          {/* Markdown rendered and sanitised by the engine. */}
          <Prose html={data.body_html} />
        </Box>
      )}
    </Page>
  )
}
