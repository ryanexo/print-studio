import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: '../../dist/server-render',
    rolldownOptions: { input: 'render.html' },
  },
})
