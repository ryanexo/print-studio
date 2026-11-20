import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(new URL('../public/playground', import.meta.url)),
  },
  plugins: [vue()],
  root: fileURLToPath(new URL('.', import.meta.url)),
})
