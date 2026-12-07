import { COLORS, SCHEMES } from '../theme.ts'

/**
 * Categorical colours for charts, in a fixed order validated for colour-blind readers
 * (adjacent pairs) on the panel surface of each scheme; the light and dark steps are in
 * theme.ts (series1 to series8). A disease keeps its slot whatever the filters show:
 * the slot comes from its place in the full disease list, never from its rank on screen.
 * Beyond eight diseases the rest share a neutral "other" grey.
 */
export const SERIES = [
  COLORS.series1, COLORS.series2, COLORS.series3, COLORS.series4,
  COLORS.series5, COLORS.series6, COLORS.series7, COLORS.series8,
]
export const OTHER = COLORS.seriesOther

/** Single-series marks (the bars by place): the console's primary colour. */
export const PRIMARY = COLORS.primary
/**
 * Map markers are drawn on a canvas, which cannot read CSS variables, over map tiles that are
 * light in both schemes, so they use the light scheme's indigo.
 */
export const MAP_MARKER = SCHEMES.light.primary
export const MAP_MARKER_HOVER = SCHEMES.light.primaryDark

export function seriesColor(allNames: string[], name: string): string {
  const index = allNames.indexOf(name)
  return index >= 0 && index < SERIES.length ? SERIES[index] : OTHER
}
