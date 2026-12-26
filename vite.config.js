import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  // Without its storage name a deployment would no longer see what people saved on it.
  if (command === 'build' && ['firebase', 'csv'].includes(env.VITE_BACKEND) && !env.VITE_STORAGE_PREFIX) {
    throw new Error('Set VITE_STORAGE_PREFIX for a ' + env.VITE_BACKEND + ' build: fb: or csv: (see .env.example).')
  }
  return {
    plugins: [react()],
    base: './',
  }
})
