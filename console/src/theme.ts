import { alpha, createTheme } from '@mui/material/styles'

/**
 * The console's look. Deep estuary teal for the frame and actions, turmeric for what needs
 * attention, red for deaths and rejections. Panels are white with hairline borders; the one
 * strong element is the teal band at the top of the dashboard.
 */
export const COLORS = {
  band: '#0A3D44',
  bandText: '#E6F1F1',
  bandMuted: '#9FC2C4',
  teal: '#0E5A63',
  tealDark: '#083B41',
  turmeric: '#E3A21A',
  red: '#C4352B',
  green: '#2E7D4F',
  violet: '#6A4C9C',
  ink: '#14232B',
  muted: '#5B6B73',
  line: '#DCE3E5',
  page: '#F3F6F6',
}

const FONT = '"Public Sans Variable", "Public Sans", "Noto Sans", system-ui, sans-serif'

export const theme = createTheme({
  palette: {
    primary: { main: COLORS.teal, dark: COLORS.tealDark, contrastText: '#ffffff' },
    secondary: { main: COLORS.turmeric, contrastText: COLORS.ink },
    error: { main: COLORS.red },
    warning: { main: '#B7791F' },
    success: { main: COLORS.green },
    info: { main: '#2F6690' },
    text: { primary: COLORS.ink, secondary: COLORS.muted },
    divider: COLORS.line,
    background: { default: COLORS.page, paper: '#ffffff' },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: FONT,
    fontSize: 14,
    h1: { fontSize: '1.875rem', fontWeight: 720, letterSpacing: '-0.02em', lineHeight: 1.2 },
    h2: { fontSize: '1.125rem', fontWeight: 680, letterSpacing: '-0.01em', lineHeight: 1.35 },
    h3: { fontSize: '0.9375rem', fontWeight: 650, lineHeight: 1.4 },
    subtitle1: { fontSize: '1rem', lineHeight: 1.55 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.6 },
    body2: { fontSize: '0.875rem', lineHeight: 1.55 },
    caption: { fontSize: '0.8125rem', lineHeight: 1.45 },
    button: { textTransform: 'none', fontWeight: 620, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        a: { color: COLORS.teal },
        '::selection': { background: alpha(COLORS.turmeric, 0.35) },
        ':focus-visible': { outline: `2px solid ${COLORS.turmeric}`, outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { outlined: { borderColor: COLORS.line }, rounded: { borderRadius: 12 } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 8, paddingInline: 14 }, sizeSmall: { paddingInline: 10 } },
    },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiFormControl: { defaultProps: { size: 'small' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { backgroundColor: '#ffffff' },
        notchedOutline: { borderColor: '#C9D3D6' },
      },
    },
    MuiChip: {
      styleOverrides: { root: { fontWeight: 600, borderRadius: 999 }, sizeSmall: { fontSize: '0.75rem', height: 22 } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: COLORS.line, fontVariantNumeric: 'tabular-nums' },
        head: { color: COLORS.muted, fontWeight: 600, fontSize: '0.8125rem', backgroundColor: '#FAFBFB' },
      },
    },
    MuiTab: {
      styleOverrides: { root: { textTransform: 'none', fontWeight: 600, minHeight: 44, fontSize: '0.9375rem' } },
    },
    MuiTabs: { styleOverrides: { root: { minHeight: 44 } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: COLORS.ink, fontSize: '0.8125rem' } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 10 } } },
    MuiLink: { defaultProps: { underline: 'hover' } },
  },
})
