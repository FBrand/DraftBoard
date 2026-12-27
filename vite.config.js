import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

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
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  // Without its storage name a deployment would no longer see what people saved on it.
  // A build that names no backend is the root site's, whose name is the empty one.
  if (command === 'build' && ['firebase', 'csv'].includes(env.VITE_BACKEND) && !env.VITE_STORAGE_PREFIX) {
    throw new Error('Set VITE_STORAGE_PREFIX for a ' + env.VITE_BACKEND + ' build: fb: or csv: (see .env.example).')
  }
  const ownFolder = (env.VITE_BACKEND || 'csv') === 'csv'
    && (env.VITE_DATA_URL || 'data/') === 'data/' && env.VITE_DATA_LIST !== 'github'
  let outDir = 'dist'
  return {
    plugins: [
      react(),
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
