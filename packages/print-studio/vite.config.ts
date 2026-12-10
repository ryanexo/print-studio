import {
  createBrowserLibraryConfig,
  createLibraryConfig,
  createSharedConfig,
  designerFramePlugin,
  scopedCssPlugin,
} from '@printstack/vite-plugins'
import { defineConfig, mergeConfig } from 'vite'

export default defineConfig(({ mode }) => {
  if (mode === 'browser-printer') {
    return mergeConfig(
      createBrowserLibraryConfig({
        entry: 'src/printer.ts',
        fileName: 'print-studio.printer',
        name: 'PrintStudioPrinter',
      }),
      defineConfig({
        build: { emptyOutDir: false },
        define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      }),
    )
  }

  const commonConfig = mergeConfig(
    createSharedConfig(),
    defineConfig({
      base: './',
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [designerFramePlugin(), scopedCssPlugin()],
    }),
  )

  if (mode === 'browser' || mode === 'browser-iife') {
    const iife = mode === 'browser-iife'
    return mergeConfig(
      commonConfig,
      defineConfig({
        build: {
          emptyOutDir: !iife,
          lib: {
            cssFileName: 'print-studio',
            entry: iife
              ? 'src/index.ts'
              : {
                  'print-studio.es': 'src/index.ts',
                  'print-studio.loader': 'src/browser-loader.ts',
                },
            fileName: (_format, entryName) =>
              iife ? 'print-studio.iife.js' : `${entryName}.js`,
            formats: iife ? ['iife'] : ['es'],
            name: 'PrintStudio',
          },
          outDir: 'dist/browser',
          rolldownOptions: {
            output: iife
              ? { codeSplitting: false }
              : { chunkFileNames: 'chunks/[name]-[hash].js' },
          },
        },
      }),
    )
  }

  return mergeConfig(
    commonConfig,
    createLibraryConfig({
      declarations: {
        copyDtsFiles: true,
        exclude: ['src/**/__tests__/**', 'src/**/*.test.ts', 'src/**/*.vue'],
        include: ['src/**/*'],
        processor: 'vue',
      },
      library: {
        cssFileName: 'style',
        entry: {
          core: 'src/core/index.ts',
          index: 'src/index.ts',
          printer: 'src/printer.ts',
          startup: 'src/startup.ts',
        },
      },
    }),
  )
})
