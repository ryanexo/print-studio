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
        'print-preview': fileURLToPath(
          new URL('./windows/print-preview.html', import.meta.url),
        ),
        render: fileURLToPath(
          new URL('./windows/render.html', import.meta.url),
        ),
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
