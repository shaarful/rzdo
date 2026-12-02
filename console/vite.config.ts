import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Everything Django serves. In development the browser only talks to Vite (port 5173), and
// Vite passes these paths on to Django (port 8000), so the session cookie and CSRF work exactly
// as they do behind nginx in production. Keep in step with nginx/console.conf.
const ENGINE_PATHS = ['/api', '/admin', '/accounts', '/crawl', '/llm', '/health', '/static', '/media']
const ENGINE_URL = process.env.ENGINE_URL ?? 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: Object.fromEntries(ENGINE_PATHS.map((path) => [path, { target: ENGINE_URL }])),
  },
})
