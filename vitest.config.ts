import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'

import { designerFramePlugin } from './packages/print-studio/build/designer-frame-plugin.ts'
import { createSharedConfig } from './packages/print-studio/build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    resolve: {
      alias: [
        {
          find: '@',
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/core$/,
          replacement: fileURLToPath(
            new URL(
              './packages/print-studio/src/core/index.ts',
              import.meta.url,
            ),
          ),
        },
        {
          find: /^@printstack\/print-studio\/designer$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/designer.ts', import.meta.url),
          ),
        },
      ],
    },
    test: {
      exclude: [...configDefaults.exclude, '**/dist/**', '**/.turbo/**'],
      setupFiles: ['./tests/vitest.setup.ts'],
    },
  }),
)
