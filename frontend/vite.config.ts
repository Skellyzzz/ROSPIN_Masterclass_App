import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { copyFileSync, cpSync, mkdirSync } from 'node:fs'
import path from 'path'
import sirv from 'sirv'
import { PAGES } from './src/pages.ts'

// The host serves files only (no rewrite to index.html), so a direct visit or a refresh on /login would get
// "Not Found". After each build, copy index.html to <page>/index.html for every page in src/pages.ts, and to
// 404.html for addresses not listed there; React then reads the address and shows the right page.
function pageCopies(): Plugin {
  let outDir = ''
  return {
    name: 'page-copies',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const index = path.join(outDir, 'index.html')
      for (const page of Object.values(PAGES)) {
        if (page === '/') continue
        const dir = path.join(outDir, page)
        mkdirSync(dir, { recursive: true })
        copyFileSync(index, path.join(dir, 'index.html'))
      }
      copyFileSync(index, path.join(outDir, '404.html'))
    },
  }
}

function gisPrototype(): Plugin {
  const source = path.resolve(import.meta.dirname, '../gis/outputs/webapp')
  let outDir = ''
  return {
    name: 'gis-prototype',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/gis-prototype', sirv(source, { dev: true }))
    },
    closeBundle() {
      cpSync(source, path.join(outDir, 'gis-prototype'), { recursive: true })
    },
  }
}


export default defineConfig({
  plugins: [react(), tailwindcss(), pageCopies(), gisPrototype()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    env: {
      VITE_API_URL: 'http://localhost:8000',
    },
  },
})
