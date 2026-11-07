import tailwindcss from '@tailwindcss/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

import { packagePlugin } from './build/package-plugin'
import { scopedCssPlugin } from './build/scoped-css-plugin'

export default defineConfig({
  base: './',
  build: {
    lib: {
      cssFileName: 'style',
      entry: {
        core: 'src/core/index.ts',
        index: 'src/index.ts',
        vue: 'src/vue.ts',
      },
      formats: ['es'],
    },
    outDir: 'lib',
    rollupOptions: {
      external: (id) =>
        /^(vue|pinia|tdesign-icons-vue-next|vue-i18n)(\/|$)/.test(id),
    },
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  esbuild: { jsx: 'automatic', jsxImportSource: 'vue' },
  plugins: [
    packagePlugin(),
    vue(),
    tailwindcss(),
    AutoImport({
      dts: false,
      resolvers: [TDesignResolver({ library: 'vue-next' })],
    }),
    Components({
      dts: false,
      resolvers: [TDesignResolver({ library: 'vue-next' })],
    }),
    dts({
      afterDiagnostic(diagnostics) {
        if (diagnostics.some((diagnostic) => diagnostic.category === 1)) {
          throw new Error('Library declaration generation failed')
        }
      },
      exclude: [
        'src/**/__tests__/**',
        'src/main.ts',
        'src/bootstrap.ts',
        'src/app.vue',
      ],
      include: ['src'],
    }),
    scopedCssPlugin(),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
})
