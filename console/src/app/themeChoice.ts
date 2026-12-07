import { createContext, useContext } from 'react'

import { DEFAULT_PALETTE, PALETTES } from '../palettes.ts'

/** Where the reader's colour theme is remembered (light or dark is MUI's own "mui-mode"). */
const STORAGE_KEY = 'rzdo-theme'

export type ThemeChoice = { id: string; setId: (id: string) => void }

export const ThemeChoiceContext = createContext<ThemeChoice>({ id: DEFAULT_PALETTE, setId: () => {} })

/** The colour theme in use, and a way to change it (the palette menu in the header). */
export function useThemeChoice(): ThemeChoice {
  return useContext(ThemeChoiceContext)
}

export function savedThemeId(): string {
  try {
    const id = localStorage.getItem(STORAGE_KEY)
    if (id && PALETTES.some((p) => p.id === id)) return id
  } catch {
    // Storage blocked: use the default.
  }
  return DEFAULT_PALETTE
}

export function saveThemeId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
}
