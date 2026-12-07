import CheckRounded from '@mui/icons-material/CheckRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlined from '@mui/icons-material/LightModeOutlined'
import LogoutRounded from '@mui/icons-material/LogoutRounded'
import MenuRounded from '@mui/icons-material/MenuRounded'
import NotificationsNoneRounded from '@mui/icons-material/NotificationsNoneRounded'
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded'
import PaletteOutlined from '@mui/icons-material/PaletteOutlined'
import AppBar from '@mui/material/AppBar'
import Avatar from '@mui/material/Avatar'
import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useColorScheme } from '@mui/material/styles'
import { Suspense, useState } from 'react'
import { Link as RouterLink, NavLink, Outlet } from 'react-router'

import { hasRole, signInUrl, signOutUrl, useMe } from '../features/auth/useMe.ts'
import { HelpWidget } from '../features/cms/HelpWidget.tsx'
import { useModerationSummary } from '../features/moderation/api.ts'
import { PALETTES } from '../palettes.ts'
import { Loading, Page } from '../shared/ui.tsx'
import { COLORS } from '../theme.ts'
import { useThemeChoice } from './themeChoice.ts'

const PUBLIC_LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/reports', label: 'Reports' },
  { to: '/newsletters', label: 'Newsletters' },
  { to: '/news', label: 'News' },
  { to: '/help', label: 'Help' },
]

const navButton = {
  color: COLORS.bandText,
  fontWeight: 600,
  px: 1.5,
  height: 64,
  borderRadius: 0,
  position: 'relative',
  whiteSpace: 'nowrap',
  flexShrink: 0,
  '&:hover': { bgcolor: COLORS.bandHover },
  '&.active': { color: COLORS.bandStrong },
  '&.active::after': {
    content: '""',
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    height: 3,
    borderRadius: '3px 3px 0 0',
    bgcolor: COLORS.bandMark,
  },
} as const

/** The number of events waiting, beside the Moderation link (FR-16 in-app notification). */
function WaitingBadge({ waiting }: { waiting: number }) {
  return (
    <Box
      component="span"
      className="badge"
      title={`${waiting} events waiting for review`}
      sx={{
        ml: 0.75,
        minWidth: 20,
        height: 20,
        px: 0.75,
        borderRadius: 10,
        bgcolor: COLORS.accent,
        color: 'secondary.contrastText',
        fontSize: '0.75rem',
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {waiting}
    </Box>
  )
}

/**
 * Switches between the light and dark schemes. Until the reader chooses, the console follows the
 * computer's setting; MUI remembers the choice in localStorage ("mui-mode").
 */
function SchemeSwitch() {
  const { mode, systemMode, setMode } = useColorScheme()
  if (!mode) return null
  const dark = (mode === 'system' ? systemMode : mode) === 'dark'
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={() => setMode(dark ? 'light' : 'dark')} sx={{ color: COLORS.bandText, flexShrink: 0 }}>
        {dark ? <LightModeOutlined fontSize="small" /> : <DarkModeOutlined fontSize="small" />}
      </IconButton>
    </Tooltip>
  )
}

/** Picks one of the colour themes in palettes.ts; the choice is remembered in this browser. */
function ThemePicker() {
  const { id, setId } = useThemeChoice()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Tooltip title="Colour theme">
        <IconButton
          aria-label="Colour theme"
          aria-haspopup="menu"
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ color: COLORS.bandText, flexShrink: 0 }}
        >
          <PaletteOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, width: 320 } } }}
      >
        {PALETTES.flatMap((p, i) => [
          ...(i === 0 || PALETTES[i - 1].group !== p.group
            ? [
                <ListSubheader key={`group-${p.group}`} sx={{ lineHeight: '32px', fontWeight: 700 }}>
                  {p.group}
                </ListSubheader>,
              ]
            : []),
          <MenuItem
            key={p.id}
            selected={p.id === id}
            onClick={() => {
              setId(p.id)
              setAnchor(null)
            }}
            sx={{ gap: 1.5, alignItems: 'flex-start', py: 1.25, whiteSpace: 'normal' }}
          >
            <Box
              aria-hidden
              sx={{ display: 'flex', flex: 'none', mt: 0.25, borderRadius: 1, overflow: 'hidden', border: `1px solid ${COLORS.line}` }}
            >
              {[p.light.page, p.light.band, p.light.success, p.light.accent].map((c, i) => (
                <Box key={i} sx={{ width: 14, height: 28, bgcolor: c }} />
              ))}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 650 }}>
                {p.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {p.description}
              </Typography>
            </Box>
            {p.id === id && <CheckRounded fontSize="small" sx={{ mt: 0.25, color: COLORS.primary }} />}
          </MenuItem>,
        ])}
      </Menu>
    </>
  )
}

function BrandMark() {
  return (
    <Box component="svg" viewBox="0 0 28 28" sx={{ width: 28, height: 28, flex: 'none' }} aria-hidden>
      <circle cx="14" cy="14" r="12.5" fill="none" style={{ stroke: COLORS.bandMuted }} strokeWidth="1.5" />
      <circle cx="14" cy="14" r="7.5" fill="none" style={{ stroke: COLORS.bandMuted }} strokeWidth="1.5" opacity="0.6" />
      <circle cx="18.5" cy="10" r="3.5" style={{ fill: COLORS.accent }} />
    </Box>
  )
}

export function Layout() {
  const { data: me } = useMe()
  const isModerator = hasRole(me, 'Moderator')
  const isAdmin = hasRole(me, 'Admin')
  // FR-16 in-app notification: the number of events waiting, refreshed every 30 seconds.
  const { data: summary } = useModerationSummary(isModerator)
  const waiting = summary ? summary.pending + summary.escalated : 0
  const [drawer, setDrawer] = useState(false)
  const [accountMenu, setAccountMenu] = useState<HTMLElement | null>(null)
  // Moderators and admins have eight links, which fit only from the lg breakpoint (1200px);
  // below it they get the drawer. Everyone else has five, which fit from md (900px).
  const full = isModerator ? 'lg' : 'md'

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" elevation={0} enableColorOnDark sx={{ bgcolor: COLORS.band, color: COLORS.bandText }}>
        <Toolbar sx={{ minHeight: { xs: 64 }, gap: 1, px: { xs: 1.5, md: 3 } }}>
          <IconButton
            color="inherit"
            aria-label={waiting > 0 ? `Open navigation (${waiting} events waiting for review)` : 'Open navigation'}
            onClick={() => setDrawer(true)}
            sx={{ display: { [full]: 'none' } }}
          >
            <Badge
              badgeContent={waiting}
              max={99}
              sx={{ '& .MuiBadge-badge': { bgcolor: COLORS.accent, color: 'secondary.contrastText', fontWeight: 700 } }}
            >
              <MenuRounded />
            </Badge>
          </IconButton>
          <Stack
            component={RouterLink}
            to="/"
            direction="row"
            spacing={1.25}
            sx={{ alignItems: 'center', color: 'inherit', textDecoration: 'none', mr: { [full]: 2 }, flexShrink: 0 }}
          >
            <BrandMark />
            <Box>
              <Typography sx={{ fontWeight: 760, fontSize: '1.0625rem', letterSpacing: '0.01em', lineHeight: 1.1 }}>
                RZDO-EWS
              </Typography>
              <Typography
                sx={{ fontSize: '0.6875rem', color: COLORS.bandMuted, lineHeight: 1.2, display: { xs: 'none', xl: 'block' } }}
              >
                Zoonotic disease observatory
              </Typography>
            </Box>
          </Stack>

          <Box component="nav" sx={{ display: { xs: 'none', [full]: 'flex' }, alignItems: 'center', flex: 1, minWidth: 0 }}>
            {PUBLIC_LINKS.map((link) => (
              <Button key={link.to} component={NavLink} to={link.to} end={link.end} sx={navButton}>
                {link.label}
              </Button>
            ))}
            {isModerator && (
              <>
                <Divider orientation="vertical" flexItem sx={{ borderColor: COLORS.bandLine, my: 2, mx: 1 }} />
                <Button component={NavLink} to="/moderation" end sx={navButton}>
                  Moderation
                  {waiting > 0 && <WaitingBadge waiting={waiting} />}
                </Button>
                <Button component={NavLink} to="/moderation/newsletters" sx={navButton}>
                  Write newsletter
                </Button>
              </>
            )}
            {isAdmin && (
              <Button href="/admin/" sx={navButton} endIcon={<OpenInNewRounded sx={{ fontSize: '16px !important' }} />}>
                Admin
              </Button>
            )}
          </Box>
          <Box sx={{ flex: { xs: 1, [full]: 'none' } }} />
          <ThemePicker />
          <SchemeSwitch />

          {me?.authenticated ? (
            <>
              <Button
                onClick={(e) => setAccountMenu(e.currentTarget)}
                aria-haspopup="menu"
                sx={{ color: COLORS.bandText, gap: 1, px: 1, flexShrink: 0 }}
              >
                <Avatar sx={{ width: 30, height: 30, bgcolor: COLORS.accent, color: 'secondary.contrastText', fontSize: '0.875rem', fontWeight: 700 }}>
                  {(me.name || me.email || '?').slice(0, 1).toUpperCase()}
                </Avatar>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {me.name}
                </Box>
              </Button>
              <Menu
                anchorEl={accountMenu}
                open={Boolean(accountMenu)}
                onClose={() => setAccountMenu(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{ paper: { sx: { mt: 1, minWidth: 220 } } }}
              >
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 650 }}>
                    {me.email}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {me.role}
                  </Typography>
                </Box>
                <Divider />
                <MenuItem component={RouterLink} to="/account" onClick={() => setAccountMenu(null)}>
                  <ListItemIcon>
                    <NotificationsNoneRounded fontSize="small" />
                  </ListItemIcon>
                  Account and email alerts
                </MenuItem>
                <MenuItem component="a" href={signOutUrl()}>
                  <ListItemIcon>
                    <LogoutRounded fontSize="small" />
                  </ListItemIcon>
                  Sign out
                </MenuItem>
              </Menu>
            </>
          ) : (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Button component={NavLink} to="/account" sx={{ ...navButton, display: { xs: 'none', sm: 'inline-flex' } }}>
                Email alerts
              </Button>
              <Button href={signInUrl()} variant="contained" color="secondary">
                Sign in
              </Button>
            </Stack>
          )}
        </Toolbar>
      </AppBar>

      <Drawer open={drawer} onClose={() => setDrawer(false)} slotProps={{ paper: { sx: { width: 280 } } }}>
        <Stack direction="row" sx={{ alignItems: 'center', px: 2, py: 1.5 }}>
          <Typography sx={{ fontWeight: 760, flex: 1 }}>RZDO-EWS</Typography>
          <IconButton aria-label="Close navigation" onClick={() => setDrawer(false)}>
            <CloseRounded />
          </IconButton>
        </Stack>
        <Divider />
        <List onClick={() => setDrawer(false)}>
          {PUBLIC_LINKS.map((link) => (
            <ListItemButton key={link.to} component={NavLink} to={link.to} end={link.end}>
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
          {isModerator && (
            <>
              <ListSubheader>Moderators</ListSubheader>
              <ListItemButton component={NavLink} to="/moderation" end>
                <ListItemText primary={waiting > 0 ? `Moderation (${waiting})` : 'Moderation'} />
              </ListItemButton>
              <ListItemButton component={NavLink} to="/moderation/newsletters">
                <ListItemText primary="Write newsletter" />
              </ListItemButton>
            </>
          )}
          {isAdmin && (
            <ListItemButton component="a" href="/admin/">
              <ListItemText primary="Admin" />
            </ListItemButton>
          )}
          <Divider sx={{ my: 1 }} />
          <ListItemButton component={NavLink} to="/account">
            <ListItemText primary={me?.authenticated ? 'Account and email alerts' : 'Email alerts'} />
          </ListItemButton>
        </List>
      </Drawer>

      <Box component="main" sx={{ flex: 1 }}>
        <Suspense
          fallback={
            <Page>
              <Loading />
            </Page>
          }
        >
          <Outlet />
        </Suspense>
      </Box>

      <Box component="footer" sx={{ borderTop: `1px solid ${COLORS.line}`, py: 3, px: { xs: 2, md: 3 }, bgcolor: COLORS.surface }}>
        <Typography variant="caption" color="text.secondary">
          Regional Zoonotic Disease Observatory and Early Warning System. Events shown here have been checked by
          epidemiologists before publication.
        </Typography>
      </Box>
      <HelpWidget />
    </Box>
  )
}
