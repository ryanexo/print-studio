import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'

import { designerFramePlugin } from './scripts/print-studio-build/designer-frame-plugin.ts'
import { createSharedConfig } from './scripts/print-studio-build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    resolve: {
      alias: [
        {
          find: /^@printstack\/print-protocol\/(web|server)$/,
          replacement: fileURLToPath(
            new URL('./packages/print-protocol/src/$1.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-protocol$/,
          replacement: fileURLToPath(
            new URL('./packages/print-protocol/src/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/client$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/client.ts', import.meta.url),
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
        {
          find: /^@printstack\/print-studio\/ui$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/ui.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/design-system\.css$/,
          replacement: fileURLToPath(
            new URL(
              './packages/print-studio/src/styles/design-system.css',
              import.meta.url,
            ),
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
