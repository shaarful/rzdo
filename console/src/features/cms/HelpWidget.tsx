import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import QuestionMarkRounded from '@mui/icons-material/QuestionMarkRounded'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Fab from '@mui/material/Fab'
import Grow from '@mui/material/Grow'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { Link as RouterLink, useLocation } from 'react-router'

import { Loading, Prose } from '../../shared/ui.tsx'
import { COLORS } from '../../theme.ts'
import { useHelp, useHelpList } from './api.ts'

/** The contextual help button on every page: articles chosen for the current page (§3.7). */
export function HelpWidget() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState<string | null>(null)
  const { data } = useHelpList({ page: pathname }, open)

  return (
    <Box sx={{ position: 'fixed', right: { xs: 16, md: 24 }, bottom: { xs: 16, md: 24 }, zIndex: 1200 }}>
      <Grow in={open} style={{ transformOrigin: 'bottom right' }} unmountOnExit>
        <Paper
          role="dialog"
          aria-label="Help for this page"
          elevation={12}
          sx={{
            position: 'absolute',
            right: 0,
            bottom: 68,
            width: { xs: 'calc(100vw - 32px)', sm: 380 },
            maxHeight: '70vh',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 3,
            overflow: 'hidden',
          }}
        >
          <Stack direction="row" sx={{ alignItems: 'center', px: 1.5, py: 1, bgcolor: COLORS.band, color: COLORS.bandText }}>
            {reading ? (
              <Button
                size="small"
                startIcon={<ArrowBackRounded />}
                onClick={() => setReading(null)}
                sx={{ color: 'inherit', flex: 'none' }}
              >
                Help
              </Button>
            ) : (
              <Typography sx={{ fontWeight: 650, px: 0.5 }}>Help for this page</Typography>
            )}
            <Box sx={{ flex: 1 }} />
            <IconButton size="small" aria-label="Close help" onClick={() => setOpen(false)} sx={{ color: 'inherit' }}>
              <CloseRounded fontSize="small" />
            </IconButton>
          </Stack>
          <Box sx={{ overflowY: 'auto', p: reading ? 2 : 0 }}>
            {reading ? (
              <HelpBody slug={reading} />
            ) : (
              <>
                {data && data.length === 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                    No help is written for this page yet. The help centre covers everything else.
                  </Typography>
                )}
                <List dense disablePadding>
                  {data?.map((item) => (
                    <ListItemButton key={item.id} onClick={() => setReading(item.slug)} divider>
                      <ListItemText primary={item.title} slotProps={{ primary: { sx: { fontWeight: 600 } } }} />
                    </ListItemButton>
                  ))}
                </List>
                <Box sx={{ p: 2 }}>
                  <Link component={RouterLink} to="/help" onClick={() => setOpen(false)} sx={{ fontWeight: 600 }}>
                    Open the help centre
                  </Link>
                </Box>
              </>
            )}
          </Box>
        </Paper>
      </Grow>
      <Fab
        aria-expanded={open}
        aria-label="Help"
        title="Help for this page"
        onClick={() => setOpen(!open)}
        sx={{ bgcolor: COLORS.accent, color: 'secondary.contrastText', '&:hover': { bgcolor: 'secondary.dark' } }}
      >
        {open ? <CloseRounded /> : <QuestionMarkRounded />}
      </Fab>
    </Box>
  )
}

function HelpBody({ slug }: { slug: string }) {
  const { data } = useHelp(slug)
  if (!data) return <Loading />
  return (
    <div className="help-body">
      <Typography variant="h3" sx={{ mb: 1 }}>
        {data.title}
      </Typography>
      <Prose html={data.body_html} small />
      <Link component={RouterLink} to={`/help/${slug}`} sx={{ fontWeight: 600, display: 'inline-block', mt: 1 }}>
        Open in the help centre
      </Link>
    </div>
  )
}
