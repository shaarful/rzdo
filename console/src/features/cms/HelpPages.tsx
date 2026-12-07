import PlayCircleOutlineRounded from '@mui/icons-material/PlayCircleOutlineRounded'
import SearchRounded from '@mui/icons-material/SearchRounded'
import Box from '@mui/material/Box'
import InputAdornment from '@mui/material/InputAdornment'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { Empty, ErrorMessage, Loading, Page, PageHeader, Prose } from '../../shared/ui.tsx'
import { CATEGORY_LABELS, type HelpItem, useHelp, useHelpList } from './api.ts'

/** The in-app help centre: searchable FAQ, guides and tutorials (SRS §3.7). */
export function HelpCentrePage() {
  const [search, setSearch] = useState('')
  const { data } = useHelpList({ q: search.trim() || undefined })
  const groups = new Map<string, HelpItem[]>()
  for (const item of data ?? []) groups.set(item.category, [...(groups.get(item.category) ?? []), item])

  return (
    <Page width="narrow">
      <PageHeader title="Help centre" subtitle="Answers, guides and short videos on using the observatory." />
      <TextField
        type="search"
        fullWidth
        size="medium"
        placeholder="Search the help centre"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{
          htmlInput: { 'aria-label': 'Search the help centre' },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded />
              </InputAdornment>
            ),
          },
        }}
        sx={{ mb: 3 }}
      />
      {data && data.length === 0 && <Empty>Nothing found. Try other words, or fewer of them.</Empty>}
      <Stack spacing={3}>
        {[...groups.entries()].map(([category, items]) => (
          <Box key={category}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {CATEGORY_LABELS[category] ?? category}
            </Typography>
            <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
              <List disablePadding>
                {items.map((item, i) => (
                  <ListItemButton
                    key={item.id}
                    component={RouterLink}
                    to={`/help/${item.slug}`}
                    divider={i < items.length - 1}
                    sx={{ py: 1.25 }}
                  >
                    <ListItemText primary={item.title} slotProps={{ primary: { sx: { fontWeight: 600 } } }} />
                    {item.video_url && (
                      <ListItemIcon sx={{ minWidth: 0, color: 'text.secondary' }} title="Has a video">
                        <PlayCircleOutlineRounded fontSize="small" />
                      </ListItemIcon>
                    )}
                  </ListItemButton>
                ))}
              </List>
            </Paper>
          </Box>
        ))}
      </Stack>
    </Page>
  )
}

function videoEmbed(url: string): string | null {
  const youtube = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/)
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`
  const vimeo = url.match(/vimeo\.com\/(\d+)/)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`
  return null
}

const videoSx = { width: '100%', aspectRatio: '16 / 9', border: 0, borderRadius: 3, mb: 3, display: 'block', bgcolor: '#000' }

export function HelpArticlePage() {
  const slug = useParams().slug ?? ''
  const { data, isPending, error } = useHelp(slug)
  const embed = data?.video_url ? videoEmbed(data.video_url) : null
  return (
    <Page width="narrow">
      {isPending && <Loading />}
      {error && <ErrorMessage>This help article is not available. Search the help centre instead.</ErrorMessage>}
      {data && (
        <Box component="article">
          <PageHeader back={{ to: '/help', label: 'Help centre' }} title={data.title} />
          {embed && (
            <Box
              component="iframe"
              src={embed}
              title={data.title}
              allow="accelerometer; encrypted-media; picture-in-picture"
              allowFullScreen
              sx={videoSx}
            />
          )}
          {data.video_url && !embed && (
            <Box component="video" src={data.video_url} controls sx={videoSx}>
              <a href={data.video_url}>Watch the video</a>
            </Box>
          )}
          <Prose html={data.body_html} />
        </Box>
      )}
    </Page>
  )
}
