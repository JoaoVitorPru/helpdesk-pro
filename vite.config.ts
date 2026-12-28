import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { calcularVersaoSw, injetarVersaoSw } from './src/lib/versaoSw.ts'

/**
 * PWA: manifesto de pré-cache (todos os chunks, inclusive lazy) e sw.js com
 * a versão DESTE build. public/sw.js é o fonte (com o marcador de versão);
 * dist/sw.js sai com `helpdesk-pro-v<package.json>-<hash do build>` — deploy
 * novo muda os bytes do SW, o navegador detecta a atualização, o activate
 * apaga o cache da versão anterior e o app avisa "Nova versão".
 */
function pwaBuild(): Plugin {
  let outDir = 'dist'
  let raiz = process.cwd()
  let arquivos: string[] = []
  return {
    name: 'pwa-build',
    apply: 'build',
    configResolved(config) {
      raiz = config.root
      outDir = resolve(config.root, config.build.outDir)
    },
    generateBundle(_opcoes, bundle) {
      arquivos = Object.keys(bundle)
        .filter((nome) => /\.(js|css)$/.test(nome))
        .map((nome) => `./${nome}`)
        .sort()
      this.emitFile({
        type: 'asset',
        fileName: 'precache.json',
        source: JSON.stringify({ arquivos }),
      })
    },
    // Depois da cópia de public/: sobrescreve dist/sw.js com a versão injetada.
    closeBundle() {
      const pacote = JSON.parse(readFileSync(resolve(raiz, 'package.json'), 'utf8')) as { version: string }
      const fonte = readFileSync(resolve(raiz, 'public/sw.js'), 'utf8')
      const versao = calcularVersaoSw(pacote.version, arquivos, fonte)
      writeFileSync(resolve(outDir, 'sw.js'), injetarVersaoSw(fonte, versao))
    },
  }
}

// base relativa: a demo roda tanto na raiz (Vercel) quanto em
// joaovitorpru.github.io/helpdesk-pro/ (GitHub Pages)
export default defineConfig({
  plugins: [react(), pwaBuild()],
  base: './',
  build: {
    sourcemap: false,
    // Duas entradas: o app (index.html) e o widget embutível
    // (widget.html, v8.27) — página própria fora do hash para o nginx
    // liberar iframe só nela, sem enfraquecer o resto.
    rollupOptions: {
      input: {
        main: resolve('index.html'),
        widget: resolve('widget.html'),
      },
    },
  },
})
