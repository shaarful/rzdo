import { type Theme, createTheme } from '@mui/material/styles'

import { type Palette as ColourTheme, DEFAULT_PALETTE, PALETTES, type Tokens } from './palettes.ts'

/**
 * The console's look. Colours come from the themes in palettes.ts, each with a light and a dark
 * scheme; every colour is a role, served as a CSS variable, so a screen styled with COLORS
 * follows whichever theme and scheme the reader picked without re-rendering.
 */
declare module '@mui/material/styles' {
  interface Palette {
    rz: Tokens
  }
  interface PaletteOptions {
    rz?: Tokens
  }
}

/** Every role as its CSS variable, for sx props and styles: `COLORS.primary` → `var(--mui-palette-rz-primary)`. */
export const COLORS = Object.fromEntries(
  Object.keys(PALETTES[0].light).map((key) => [key, `var(--mui-palette-rz-${key})`]),
) as Tokens

/** A colour at a given strength over transparent, for tints of CSS-variable colours. */
export function tint(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

/**
 * Email HTML (newsletters) carries its own dark text colours, so it always sits on a white
 * sheet, as it does in a mail client, whichever scheme the console is in.
 */
export const emailSheet = { bgcolor: '#FFFFFF', color: '#1A1F2E', colorScheme: 'light' } as const

const FONT = '"Public Sans Variable", "Public Sans", "Noto Sans", system-ui, sans-serif'

function palette(t: Tokens, mode: 'light' | 'dark') {
  return {
    rz: t,
    primary: { main: t.primary, dark: t.primaryDark, contrastText: mode === 'light' ? '#FFFFFF' : t.page },
    secondary: { main: t.accent, contrastText: '#1A1F2E' },
    error: { main: t.red },
    warning: { main: mode === 'light' ? '#B7791F' : '#E8B04E' },
    success: { main: t.success },
    info: { main: mode === 'light' ? '#2F6690' : '#7DB3DC' },
    text: { primary: t.ink, secondary: t.muted },
    divider: t.line,
    background: { default: t.page, paper: t.surface },
  }
}

function build(p: ColourTheme): Theme {
  return createTheme({
    cssVariables: { colorSchemeSelector: 'class' },
    colorSchemes: {
      light: { palette: palette(p.light, 'light') },
      dark: { palette: palette(p.dark, 'dark') },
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
          ':focus-visible': { outline: `2px solid ${COLORS.accentEdge}`, outlineOffset: 2 },
          // The header and the dashboard band have their own mark colour (the accent on a dark band).
          'header :focus-visible, .on-band :focus-visible': { outlineColor: COLORS.bandMark },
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
          head: { color: COLORS.tableHeadText, fontWeight: 600, fontSize: '0.8125rem', backgroundColor: COLORS.tableHead },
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
}

/** One MUI theme per palette, by id. */
export const THEMES: Record<string, Theme> = Object.fromEntries(PALETTES.map((p) => [p.id, build(p)]))
export { DEFAULT_PALETTE, PALETTES }
