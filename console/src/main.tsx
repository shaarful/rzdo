import '@fontsource-variable/public-sans'
import 'ol/ol.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App.tsx'
import { ThemeChoiceProvider } from './app/ThemeChoiceProvider.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeChoiceProvider>
      <App />
    </ThemeChoiceProvider>
  </StrictMode>,
)
