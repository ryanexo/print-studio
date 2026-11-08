import { defineConfig, mergeConfig } from 'vite'
import dts from 'vite-plugin-dts'

import { isLibExternal } from './build/lib-manifest.ts'
import { packagePlugin } from './build/package-plugin.ts'
import { scopedCssPlugin } from './build/scoped-css-plugin.ts'
import { createSharedConfig } from './build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    base: './',
    build: {
      lib: {
        cssFileName: 'style',
        entry: {
          core: 'src/core/index.ts',
          designer: 'src/designer.ts',
          index: 'src/index.ts',
          runtime: 'src/runtime/print-renderer.ts',
          vue: 'src/vue.ts',
        },
        formats: ['es'],
      },
      outDir: 'dist/lib',
      rolldownOptions: {
        external: isLibExternal,
      },
    },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [
      packagePlugin(),
      dts({
        afterDiagnostic(diagnostics) {
          if (diagnostics.some((diagnostic) => diagnostic.category === 1)) {
            throw new Error('Library declaration generation failed')
          }
        },
        exclude: ['src/**/__tests__/**', 'src/app/**'],
        include: ['src'],
      }),
      scopedCssPlugin(),
    ],
  }),
)
