import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    chunkSizeWarningLimit: 1600,
    emptyOutDir: true,
    outDir: fileURLToPath(
      new URL(
        mode === 'development'
          ? '../public/playground'
          : '../../dist/docs/playground',
        import.meta.url,
      ),
    ),
  },
  plugins: [vue()],
  root: fileURLToPath(new URL('.', import.meta.url)),
}))
