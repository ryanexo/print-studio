import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 独立设计器页面构建：产物输出到 docs/lib/public/designer，
// 文档站构建后通过 /designer/index.html 访问（与 Playground 同构）。
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(new URL('../public/designer', import.meta.url)),
  },
  plugins: [vue()],
  root: fileURLToPath(new URL('.', import.meta.url)),
})
