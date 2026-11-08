import { defineConfig, mergeConfig } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

import { createSharedConfig } from './build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(true),
  defineConfig({
    base: './',
    optimizeDeps: {
      entries: ['index.html'],
    },
    build: {
      chunkSizeWarningLimit: 800,
      outDir: 'dist/web',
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
    plugins: [vueDevTools({ launchEditor: 'webstorm' })],
    server: {
      host: true,
      port: 5188,
    },
  }),
)
