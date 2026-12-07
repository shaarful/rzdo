import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router'

import { formatDate } from '../../shared/format.ts'
import { COLORS } from '../../theme.ts'
import { useNewsList } from './api.ts'

/** News and status updates on the dashboard landing page (SRS §3.7). */
export function LatestNews() {
  const { data } = useNewsList()
  const items = data?.results.slice(0, 3) ?? []
  if (items.length === 0) return null
  return (
    <Box sx={{ mb: 3 }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', md: `repeat(${items.length}, minmax(0, 1fr))` },
        }}
      >
        {items.map((item) => (
          <Paper
            key={item.id}
            variant="outlined"
            component={RouterLink}
            to={`/news/${item.slug}`}
            className={`news-card ${item.kind}`}
            sx={{
              display: 'block',
              p: 2,
              textDecoration: 'none',
              color: 'inherit',
              borderLeft: `4px solid ${item.kind === 'status' ? COLORS.accentEdge : COLORS.primary}`,
              transition: 'border-color 120ms, background-color 120ms',
              '&:hover': { bgcolor: COLORS.surfaceAlt, borderColor: item.kind === 'status' ? COLORS.accentEdge : COLORS.primary },
            }}
          >
            <Typography
              variant="caption"
              sx={{ fontWeight: 650, color: item.kind === 'status' ? COLORS.accentInk : COLORS.primary }}
            >
              {item.kind === 'status' ? 'System status' : 'News'}, {formatDate(item.published_at)}
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 650, mt: 0.25, lineHeight: 1.35 }}>
              {item.title}
            </Typography>
            {item.summary && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {item.summary}
              </Typography>
            )}
          </Paper>
        ))}
      </Box>
      <Link component={RouterLink} to="/news" variant="body2" sx={{ display: 'inline-block', mt: 1, fontWeight: 600 }}>
        All news and updates
      </Link>
    </Box>
  )
}
