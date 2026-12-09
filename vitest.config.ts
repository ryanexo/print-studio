import {
  createSharedConfig,
  designerFramePlugin,
} from '@printstack/vite-plugins'
import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    resolve: {
      alias: [
        ...(
          [
            ['protocol', ['node']],
            ['bridge', ['studio']],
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
          find: /^@printstack\/print-studio\/ui$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/ui.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/vue$/,
          replacement: fileURLToPath(
            new URL('./packages/print-studio/src/vue.ts', import.meta.url),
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
      exclude: [
        ...configDefaults.exclude,
        '**/dist/**',
        '**/.turbo/**',
        // npm 发布工作流通过 node --test 单独运行此套件。
        'scripts/publish-packages.test.mjs',
      ],
      setupFiles: ['./tests/vitest.setup.ts'],
    },
  }),
)
