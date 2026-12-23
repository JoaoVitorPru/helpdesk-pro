import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relativa: a demo roda tanto na raiz (Vercel) quanto em
// joaovitorpru.github.io/helpdesk-pro/ (GitHub Pages)
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { sourcemap: false },
})
