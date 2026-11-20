import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: '../../dist/server-render',
    rolldownOptions: { input: 'render.html' },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(
        new URL('../../packages/print-studio/src', import.meta.url),
      ),
    },
  },
})
