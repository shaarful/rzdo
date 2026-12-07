import { createTheme } from '@mui/material/styles'

/**
 * The console's look: deep indigo for the frame and actions, saffron for what needs attention,
 * red for deaths and rejections, on a warm off-white page. Light and dark schemes share the
 * same roles; each role is a CSS variable, so a screen styled with COLORS follows the scheme
 * the reader picked without re-rendering.
 */
type Tokens = {
  /** The header and the dashboard band. Dark in both schemes. */
  band: string
  bandText: string
  bandMuted: string
  primary: string
  primaryDark: string
  /** Indigo tint behind selected or highlighted things. */
  primarySoft: string
  /** Saffron: what needs attention (waiting counts, edited fields, flags). */
  accent: string
  accentSoft: string
  accentFaint: string
  accentLine: string
  /** Text on saffron tints. */
  accentInk: string
  red: string
  redSoft: string
  redInk: string
  green: string
  greenSoft: string
  greenInk: string
  /** Escalated events. */
  violet: string
  violetSoft: string
  violetLine: string
  violetInk: string
  blueSoft: string
  blueLine: string
  blueInk: string
  ink: string
  muted: string
  line: string
  inputLine: string
  page: string
  surface: string
  /** Table heads and filter bars: a step off the surface. */
  surfaceAlt: string
  /** Neutral pills and bar tracks. */
  sunken: string
  neutralInk: string
  /** Dark tooltips and the map popup. */
  tooltip: string
  tooltipText: string
  shadow: string
  chartGrid: string
  chartBaseline: string
  /** Categorical chart colours (shared/palette.ts), validated per scheme for colour-blind readers. */
  series1: string
  series2: string
  series3: string
  series4: string
  series5: string
  series6: string
  series7: string
  series8: string
  seriesOther: string
}

declare module '@mui/material/styles' {
  interface Palette {
    rz: Tokens
  }
  interface PaletteOptions {
    rz?: Tokens
  }
}

const LIGHT: Tokens = {
  band: '#283A73',
  bandText: '#E8ECF7',
  bandMuted: '#AEB8DA',
  primary: '#283A73',
  primaryDark: '#1B2754',
  primarySoft: '#E9EDF8',
  accent: '#F09A2A',
  accentSoft: '#FCEFD9',
  accentFaint: '#FFF9EF',
  accentLine: '#EDC98A',
  accentInk: '#7A4A00',
  red: '#C8372D',
  redSoft: '#F9E1DE',
  redInk: '#8E2219',
  green: '#2E7D4F',
  greenSoft: '#DDF0E4',
  greenInk: '#1E5C38',
  violet: '#6A4C9C',
  violetSoft: '#F3EEFA',
  violetLine: '#C2B3DD',
  violetInk: '#4F3577',
  blueSoft: '#EEF3FA',
  blueLine: '#A9C4D6',
  blueInk: '#2F5670',
  ink: '#1A1F2E',
  muted: '#5C6275',
  line: '#E3E1DA',
  inputLine: '#CFCDC4',
  page: '#F6F5F1',
  surface: '#FFFFFF',
  surfaceAlt: '#FAF9F6',
  sunken: '#EEEDE7',
  neutralInk: '#4A5060',
  tooltip: '#1A1F2E',
  tooltipText: '#FFFFFF',
  shadow: 'rgba(27, 39, 84, 0.35)',
  chartGrid: '#ECEAE4',
  chartBaseline: '#A7A9B2',
  series1: '#257de0',
  series2: '#f47230',
  series3: '#00b894',
  series4: '#f2a600',
  series5: '#ee7fac',
  series6: '#008a17',
  series7: '#6a4ce2',
  series8: '#ec4647',
  seriesOther: '#9aa5b1',
}

const DARK: Tokens = {
  band: '#1A2550',
  bandText: '#E3E7F5',
  bandMuted: '#9EA9CF',
  primary: '#97A8EE',
  primaryDark: '#7D90DE',
  primarySoft: '#232D52',
  accent: '#F2A541',
  accentSoft: '#3A2C14',
  accentFaint: '#272013',
  accentLine: '#6B5020',
  accentInk: '#F6C783',
  red: '#F0706A',
  redSoft: '#3D1D1E',
  redInk: '#F5A39E',
  green: '#5BC489',
  greenSoft: '#173323',
  greenInk: '#8FDCAE',
  violet: '#B39DEB',
  violetSoft: '#2A2342',
  violetLine: '#5A4A8A',
  violetInk: '#CDBDF5',
  blueSoft: '#1A2638',
  blueLine: '#34506A',
  blueInk: '#9CC2E0',
  ink: '#E7E9F0',
  muted: '#9AA1B5',
  line: '#2A3149',
  inputLine: '#3A4260',
  page: '#0F1320',
  surface: '#171C2C',
  surfaceAlt: '#1C2235',
  sunken: '#252C42',
  neutralInk: '#C2C7D6',
  tooltip: '#2B3350',
  tooltipText: '#FFFFFF',
  shadow: 'rgba(0, 0, 0, 0.55)',
  chartGrid: '#262D42',
  chartBaseline: '#59607A',
  series1: '#338ced',
  series2: '#e76624',
  series3: '#00a888',
  series4: '#d28e05',
  series5: '#e24d8b',
  series6: '#0aac23',
  series7: '#9887ef',
  series8: '#eb6263',
  seriesOther: '#6E7891',
}

/** Every role as its CSS variable, for sx props and styles: `COLORS.primary` → `var(--mui-palette-rz-primary)`. */
export const COLORS = Object.fromEntries(
  Object.keys(LIGHT).map((key) => [key, `var(--mui-palette-rz-${key})`]),
) as Tokens

/** A colour at a given strength over transparent, for tints of CSS-variable colours. */
export function tint(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

/** The fixed values, for places that cannot read CSS variables (the map's canvas). */
export const SCHEMES = { light: LIGHT, dark: DARK }

/**
 * Email HTML (newsletters) carries its own dark text colours, so it always sits on a white
 * sheet, as it does in a mail client, whichever scheme the console is in.
 */
export const emailSheet = { bgcolor: '#FFFFFF', color: '#1A1F2E', colorScheme: 'light' } as const

const FONT = '"Public Sans Variable", "Public Sans", "Noto Sans", system-ui, sans-serif'

function palette(t: Tokens, mode: 'light' | 'dark') {
  return {
    rz: t,
    primary: { main: t.primary, dark: t.primaryDark, contrastText: mode === 'light' ? '#FFFFFF' : '#0F1320' },
    secondary: { main: t.accent, contrastText: '#1A1F2E' },
    error: { main: t.red },
    warning: { main: mode === 'light' ? '#B7791F' : '#E8B04E' },
    success: { main: t.green },
    info: { main: mode === 'light' ? '#2F6690' : '#7DB3DC' },
    text: { primary: t.ink, secondary: t.muted },
    divider: t.line,
    background: { default: t.page, paper: t.surface },
  }
}

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: { palette: palette(LIGHT, 'light') },
    dark: { palette: palette(DARK, 'dark') },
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
        a: { color: COLORS.primary },
        '::selection': { background: tint(COLORS.accent, 35) },
        ':focus-visible': { outline: `2px solid ${COLORS.accent}`, outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        // Dark-mode MUI lightens elevated paper with a white overlay; the schemes set their own surfaces.
        root: { backgroundImage: 'none' },
        outlined: { borderColor: COLORS.line },
        rounded: { borderRadius: 12 },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 8, paddingInline: 14 }, sizeSmall: { paddingInline: 10 } },
    },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiFormControl: { defaultProps: { size: 'small' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { backgroundColor: COLORS.surface },
        notchedOutline: { borderColor: COLORS.inputLine },
      },
    },
    MuiChip: {
      styleOverrides: { root: { fontWeight: 600, borderRadius: 999 }, sizeSmall: { fontSize: '0.75rem', height: 22 } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: COLORS.line, fontVariantNumeric: 'tabular-nums' },
        head: { color: COLORS.muted, fontWeight: 600, fontSize: '0.8125rem', backgroundColor: COLORS.surfaceAlt },
      },
    },
    MuiTab: {
      styleOverrides: { root: { textTransform: 'none', fontWeight: 600, minHeight: 44, fontSize: '0.9375rem' } },
    },
    MuiTabs: { styleOverrides: { root: { minHeight: 44 } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: COLORS.tooltip, color: COLORS.tooltipText, fontSize: '0.8125rem' } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 10 } } },
    MuiLink: { defaultProps: { underline: 'hover' } },
  },
})
