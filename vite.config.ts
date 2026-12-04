import path from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'client',
  server: {
    allowedHosts: true,
    fs: { allow: [path.resolve('.')] },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
})
