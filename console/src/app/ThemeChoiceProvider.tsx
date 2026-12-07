import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { type ReactNode, useMemo, useState } from 'react'

import { DEFAULT_PALETTE, THEMES } from '../theme.ts'
import { ThemeChoiceContext, saveThemeId, savedThemeId } from './themeChoice.ts'

/** Applies the reader's colour theme; light or dark within it is handled by MUI. */
export function ThemeChoiceProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState(savedThemeId)
  const choice = useMemo(
    () => ({
      id,
      setId: (next: string) => {
        setId(next)
        saveThemeId(next)
      },
    }),
    [id],
  )
  return (
    <ThemeChoiceContext.Provider value={choice}>
      <ThemeProvider theme={THEMES[id] ?? THEMES[DEFAULT_PALETTE]}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ThemeChoiceContext.Provider>
  )
}
