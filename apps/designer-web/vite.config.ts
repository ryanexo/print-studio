import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig, searchForWorkspaceRoot } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

import { designerFramePlugin } from '../../packages/print-studio/build/designer-frame-plugin.ts'
import { createSharedConfig } from '../../packages/print-studio/build/shared-config.ts'

export default defineConfig(({ command, isPreview }) =>
  mergeConfig(
    createSharedConfig(command === 'serve' && !isPreview),
    defineConfig({
      base: './',
      build: {
        chunkSizeWarningLimit: 800,
        emptyOutDir: true,
        outDir: '../../dist/web',
        rolldownOptions: {
          input: { login: 'login.html', main: 'index.html' },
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
        alias: {
          '/@sdk': fileURLToPath(
            new URL('../../packages/print-studio/src', import.meta.url),
          ),
          '/dist/lib': fileURLToPath(
            new URL('../../packages/print-studio/dist', import.meta.url),
          ),
        },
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
