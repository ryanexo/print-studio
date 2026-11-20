import { defineConfig, mergeConfig } from 'vite'
import dts from 'vite-plugin-dts'

import { designerFramePlugin } from './build/designer-frame-plugin.ts'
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
          hiprint: 'src/converters/hiprint/index.ts',
          index: 'src/index.ts',
          printer: 'src/printer.ts',
          runtime: 'src/runtime/print-renderer.ts',
          saas: 'src/plugins/saas/index.ts',
          styles: 'src/styles/lib.ts',
          vue: 'src/vue.ts',
        },
        formats: ['es'],
      },
      outDir: 'dist',
      rolldownOptions: {
        external: isLibExternal,
      },
    },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [
      designerFramePlugin(),
      packagePlugin(),
      dts({
        afterDiagnostic(diagnostics) {
          if (diagnostics.some((diagnostic) => diagnostic.category === 1)) {
            throw new Error('Library declaration generation failed')
          }
        },
        entryRoot: 'src',
        exclude: ['src/**/__tests__/**', 'src/**/*.test.ts'],
        include: ['src/**/*'],
        processor: 'vue',
        tsconfigPath: './tsconfig.json',
      }),
      scopedCssPlugin(),
    ],
  }),
)
