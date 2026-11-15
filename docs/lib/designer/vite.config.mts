import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 独立设计器页面构建：产物输出到 docs/lib/public/designer，
// 文档站构建后通过 /designer/index.html 访问（与 Playground 同构）。
const libraryRoot = new URL('../../../dist/lib/', import.meta.url)

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(new URL('../public/designer', import.meta.url)),
  },
  plugins: [vue()],
  resolve: {
    alias: [
      {
        find: /^@printstack\/print-studio\/style\.css$/,
        replacement: fileURLToPath(new URL('style.css', libraryRoot)),
      },
      {
        find: /^@printstack\/print-studio\/(core|designer|runtime|vue|saas)$/,
        replacement: fileURLToPath(new URL('$1.js', libraryRoot)),
      },
      {
        find: /^@printstack\/print-studio$/,
        replacement: fileURLToPath(new URL('index.js', libraryRoot)),
      },
    ],
  },
  root: fileURLToPath(new URL('.', import.meta.url)),
})
