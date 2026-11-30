import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(
      new URL(
        mode === 'development'
          ? '../public/designer'
          : '../../dist/docs/designer',
        import.meta.url,
      ),
    ),
  },
  plugins: [vue()],
  root: fileURLToPath(new URL('.', import.meta.url)),
}))
