import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Manifesto de pré-cache do PWA: lista todos os chunks (inclusive lazy). */
function manifestoPrecache(): Plugin {
  return {
    name: 'manifesto-precache',
    generateBundle(_opcoes, bundle) {
      const arquivos = Object.keys(bundle)
        .filter((nome) => /\.(js|css)$/.test(nome))
        .map((nome) => `./${nome}`)
        .sort()
      this.emitFile({
        type: 'asset',
        fileName: 'precache.json',
        source: JSON.stringify({ arquivos }),
      })
    },
  }
}

// base relativa: a demo roda tanto na raiz (Vercel) quanto em
// joaovitorpru.github.io/helpdesk-pro/ (GitHub Pages)
export default defineConfig({
  plugins: [react(), manifestoPrecache()],
  base: './',
  build: { sourcemap: false },
})
