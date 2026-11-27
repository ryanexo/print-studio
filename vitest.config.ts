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
        ...(
          [
            ['print-client', ['contracts', 'server', 'studio']],
            ['protocol', ['server', 'web', 'print']],
          ] as const
        ).flatMap(([name, entries]) => [
          {
            find: new RegExp(
              '^@printstack/' + name + '/(' + entries.join('|') + ')$',
            ),
            replacement: fileURLToPath(
              new URL('./packages/' + name + '/src/$1.ts', import.meta.url),
            ),
          },
          {
            find: new RegExp('^@printstack/' + name + '$'),
            replacement: fileURLToPath(
              new URL('./packages/' + name + '/src/index.ts', import.meta.url),
            ),
          },
        ]),
        {
          find: /^@printstack\/print-studio\/printer$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/printer.ts', import.meta.url),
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
