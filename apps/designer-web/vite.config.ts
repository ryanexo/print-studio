import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig, searchForWorkspaceRoot } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

import { designerFramePlugin } from '../../packages/print-studio/build/designer-frame-plugin.ts'
import { createSharedConfig } from '../../packages/print-studio/build/shared-config.ts'

export default defineConfig(({ command, isPreview }) =>
  mergeConfig(
    createSharedConfig(),
    defineConfig({
      base: './',
      build: {
        chunkSizeWarningLimit: 800,
        emptyOutDir: true,
        outDir: '../../dist/web',
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                { name: 'vue', test: /node_modules[\\/](@vue|vue)[\\/]/ },
                {
                  name: 'tdesign',
                  test: /node_modules[\\/](tdesign-vue-next|tdesign-icons-vue-next)/,
                },
                { name: 'vueuse', test: /node_modules[\\/]@vueuse[\\/]core/ },
              ],
            },
          },
        },
      },
      optimizeDeps: {
        entries: ['index.html'],
      },
      plugins: [
        designerFramePlugin(),
        vueDevTools({ launchEditor: 'webstorm' }),
      ],
      resolve: {
        alias: [
          ...(command === 'serve' && !isPreview
            ? [
                {
                  find: /^@printstack\/print-protocol\/web$/,
                  replacement: fileURLToPath(
                    new URL(
                      '../../packages/print-protocol/src/web.ts',
                      import.meta.url,
                    ),
                  ),
                },
                {
                  find: /^@printstack\/print-studio\/client$/,
                  replacement: fileURLToPath(
                    new URL(
                      '../../packages/print-studio/src/client.ts',
                      import.meta.url,
                    ),
                  ),
                },
                {
                  find: /^@printstack\/print-studio\/core$/,
                  replacement: fileURLToPath(
                    new URL(
                      '../../packages/print-studio/src/core/index.ts',
                      import.meta.url,
                    ),
                  ),
                },
                {
                  find: /^@printstack\/print-studio$/,
                  replacement: fileURLToPath(
                    new URL(
                      '../../packages/print-studio/src/index.ts',
                      import.meta.url,
                    ),
                  ),
                },
              ]
            : []),
          {
            find: '/@saas',
            replacement: fileURLToPath(
              new URL('../../packages/saas/src', import.meta.url),
            ),
          },
          {
            find: '/@sdk',
            replacement: fileURLToPath(
              new URL('../../packages/print-studio/src', import.meta.url),
            ),
          },
          {
            find: '/dist/lib',
            replacement: fileURLToPath(
              new URL('../../packages/print-studio/dist', import.meta.url),
            ),
          },
        ],
        dedupe: ['vue', 'pinia', 'vue-i18n'],
      },
      server: {
        fs: { allow: [searchForWorkspaceRoot(import.meta.dirname)] },
        host: true,
        port: 5188,
      },
    }),
  ),
)
