import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'

const EXAMPLE = 'data-example'

/** The CSV version reads a folder beside it: this one, where no other is named. */
function exampleData() {
  const files = () => readdirSync(EXAMPLE, { recursive: true }).map(String).filter(f => /\.csv$/i.test(f)).sort()
  const index = () => files().join('\n') + '\n'
  return {
    name: 'example-data',
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const path = decodeURIComponent(req.url.split('?')[0].slice(1))
        if (path !== 'index.txt' && !files().includes(path)) return next()
        res.setHeader('content-type', 'text/plain; charset=utf-8')
        res.end(path === 'index.txt' ? index() : readFileSync(join(EXAMPLE, path)))
      })
    },
    generateBundle() {
      files().forEach(f => this.emitFile({ type: 'asset', fileName: `data/${f}`, source: readFileSync(join(EXAMPLE, f)) }))
      this.emitFile({ type: 'asset', fileName: 'data/index.txt', source: index() })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(async ({ mode, command, isPreview }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const ownFolder = (env.VITE_BACKEND || 'csv') === 'csv'
    && (env.VITE_DATA_URL || 'data/') === 'data/' && env.VITE_DATA_LIST !== 'github'
  let outDir = 'dist'
  // It reloads a changed component in the dev server; a build compiles JSX without it.
  const react = command === 'serve' && !isPreview && (await import('@vitejs/plugin-react')).default
  return {
    plugins: [
      react && react(),
      ownFolder && exampleData(),
      {
        // The seeder's snapshot lies in public/ for the tests; no version reads it.
        name: 'no-snapshot',
        configResolved(config) { outDir = config.build.outDir },
        closeBundle() { rmSync(join(outDir, 'seed-snapshot.json'), { force: true }) },
      },
    ],
    base: './',
  }
})
