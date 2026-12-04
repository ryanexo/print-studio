import tailwindcss from '@tailwindcss/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { fileURLToPath, URL } from 'node:url'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, loadEnv } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'

export default defineConfig(({ mode }) => {
  const { VITE_BASE_URL } = loadEnv(mode, process.cwd())

  return {
    base: VITE_BASE_URL || '/',
    build: {
      cssTarget: 'chrome87',
      rolldownOptions: {
        onLog(level, log, defaultHandler) {
          if (log.code === 'INVALID_ANNOTATION') {
            return null
          }
          defaultHandler(level, log)
        },
      },
      target: 'es6',
    },
    css: {
      modules: {
        localsConvention: 'camelCaseOnly',
      },
    },
    plugins: [
      tailwindcss(),
      vue(),
      vueJsx(),
      vueDevTools(),
      Components({
        dts: fileURLToPath(new URL('./src/components.d.ts', import.meta.url)),
        resolvers: [
          TDesignResolver({
            library: 'vue-next',
          }),
        ],
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5176,
      proxy: {
        '/api': {
          changeOrigin: true,
          target: 'http://localhost:3001',
        },
      },
    },
  }
})
