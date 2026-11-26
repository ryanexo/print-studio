import tailwindcss from '@tailwindcss/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    emptyOutDir: false,
    outDir: 'dist/ui',
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL('./windows/index.html', import.meta.url)),
        'page-theme': fileURLToPath(
          new URL('./src/renderer/entries/page-theme.ts', import.meta.url),
        ),
        'print-preview': fileURLToPath(
          new URL('./windows/print-preview.html', import.meta.url),
        ),
        render: fileURLToPath(
          new URL('./windows/render.html', import.meta.url),
        ),
      },
      output: {
        assetFileNames(asset) {
          if (asset.names.includes('page-theme.css')) {
            return 'window-theme.css'
          }
          return 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
  oxc: { jsx: { importSource: 'vue', runtime: 'automatic' } },
  plugins: [
    vue(),
    tailwindcss(),
    AutoImport({
      dts: false,
      resolvers: [TDesignResolver({ library: 'vue-next' })],
    }),
    Components({
      dirs: [],
      dts: false,
      resolvers: [TDesignResolver({ library: 'vue-next' })],
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
