import { designerFramePlugin } from '@printstack/vite-plugins/designer-frame'
import { createSharedConfig } from '@printstack/vite-plugins/shared-config'
import { defineConfig, mergeConfig, searchForWorkspaceRoot } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

export default defineConfig(() =>
  mergeConfig(
    createSharedConfig(),
    defineConfig({
      base: './',
      build: {
        chunkSizeWarningLimit: 800,
        emptyOutDir: true,
        outDir: 'dist',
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
