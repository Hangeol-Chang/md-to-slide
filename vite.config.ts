import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, normalizePath } from 'vite'
import { docs } from './server/docs.ts'

const saved = normalizePath(fileURLToPath(new URL('docs', import.meta.url)))

export default defineConfig({
  plugins: [react(), docs()],
  // No CORS headers: other origins must not read documents.
  server: { cors: false, watch: { ignored: [`${saved}/**`] } },
  preview: { cors: false },
})
