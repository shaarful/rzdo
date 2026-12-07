import { COLORS } from '../theme.ts'

/**
 * Categorical colours for charts, in a fixed order validated for colour-blind readers
 * (adjacent pairs, light surface). A disease keeps its slot whatever the filters show:
 * the slot comes from its place in the full disease list, never from its rank on screen.
 * Beyond eight diseases the rest share a neutral "other" grey.
 */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const OTHER = '#9aa5b1'
/** Single-series marks (the map, the bars by place): the console's teal. */
export const PRIMARY = COLORS.teal
export const PRIMARY_DARK = COLORS.tealDark

export function seriesColor(allNames: string[], name: string): string {
  const index = allNames.indexOf(name)
  return index >= 0 && index < SERIES.length ? SERIES[index] : OTHER
}
