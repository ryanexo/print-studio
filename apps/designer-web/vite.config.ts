import { defineConfig, mergeConfig, searchForWorkspaceRoot } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

import { designerFramePlugin } from '../../vite-plugins/designer-frame-plugin.ts'
import { designerWebAliases } from '../../vite-plugins/designer-web-aliases.ts'
import { createSharedConfig } from '../../vite-plugins/shared-config.ts'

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
        alias: designerWebAliases(command === 'serve' && !isPreview),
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
