import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const libraryRoot = new URL('../../../dist/lib/', import.meta.url)

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [vue()],
  resolve: {
    alias: [
      {
        find: 'print-studio/style.css',
        replacement: fileURLToPath(new URL('style.css', libraryRoot)),
      },
      {
        find: 'print-studio/core',
        replacement: fileURLToPath(new URL('core.js', libraryRoot)),
      },
      {
        find: 'print-studio/designer',
        replacement: fileURLToPath(new URL('designer.js', libraryRoot)),
      },
      {
        find: 'print-studio/runtime',
        replacement: fileURLToPath(new URL('runtime.js', libraryRoot)),
      },
      {
        find: 'print-studio/vue',
        replacement: fileURLToPath(new URL('vue.js', libraryRoot)),
      },
      {
        find: /^print-studio$/,
        replacement: fileURLToPath(new URL('index.js', libraryRoot)),
      },
    ],
  },
  build: {
    outDir: fileURLToPath(new URL('../public/playground', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
  },
})
