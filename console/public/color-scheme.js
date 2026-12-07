// Applies the reader's light or dark choice before the app loads, so a dark-mode reader does
// not see a white flash. Same storage key and class names as MUI's ThemeProvider (theme.ts:
// colorSchemeSelector 'class'). A file rather than an inline script: the CSP allows only 'self'.
;(function () {
  var mode = 'system'
  try {
    mode = localStorage.getItem('mui-mode') || 'system'
  } catch (e) {}
  if (mode === 'system') mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.classList.add(mode)
})()
