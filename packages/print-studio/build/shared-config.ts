import tailwindcss from '@tailwindcss/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'

export function createSharedConfig(declarationFiles = false) {
  return defineConfig({
    oxc: { jsx: { importSource: 'vue', runtime: 'automatic' } },
    plugins: [
      vue(),
      tailwindcss(),
      AutoImport({
        dts: declarationFiles,
        resolvers: [TDesignResolver({ library: 'vue-next' })],
      }),
      Components({
        dirs: [fileURLToPath(new URL('../src/components', import.meta.url))],
        dts: declarationFiles,
        resolvers: [TDesignResolver({ library: 'vue-next' })],
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
    },
    worker: { format: 'es' },
  })
}
