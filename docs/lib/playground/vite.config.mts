import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const libraryRoot = new URL('../../../dist/lib/', import.meta.url)

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(new URL('../public/playground', import.meta.url)),
  },
  plugins: [vue()],
  resolve: {
    alias: [
      {
        find: '@printstack/print-studio/core',
        replacement: fileURLToPath(new URL('core.js', libraryRoot)),
      },
      {
        find: '@printstack/print-studio/designer',
        replacement: fileURLToPath(new URL('designer.js', libraryRoot)),
      },
      {
        find: '@printstack/print-studio/runtime',
        replacement: fileURLToPath(new URL('runtime.js', libraryRoot)),
      },
      {
        find: '@printstack/print-studio/printer',
        replacement: fileURLToPath(new URL('printer.js', libraryRoot)),
      },
      {
        find: '@printstack/print-studio/vue',
        replacement: fileURLToPath(new URL('vue.js', libraryRoot)),
      },
      {
        find: /^@printstack\/print-studio$/,
        replacement: fileURLToPath(new URL('index.js', libraryRoot)),
      },
    ],
  },
  root: fileURLToPath(new URL('.', import.meta.url)),
})
