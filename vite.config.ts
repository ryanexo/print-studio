import { defineConfig, mergeConfig } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

import { designerFramePlugin } from './build/designer-frame-plugin.ts'
import { createSharedConfig } from './build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(true),
  defineConfig({
    base: './',
    build: {
      chunkSizeWarningLimit: 800,
      outDir: 'dist/web',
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
    plugins: [designerFramePlugin(), vueDevTools({ launchEditor: 'webstorm' })],
    server: {
      host: true,
      port: 5188,
    },
  }),
)
