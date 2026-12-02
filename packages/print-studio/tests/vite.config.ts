import {
  createSharedConfig,
  designerFramePlugin,
} from '@printstack/vite-plugins'
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    publicDir: 'dist/browser',
    resolve: {
      alias: [
        {
          find: /^@printstack\/print-studio$/,
          replacement: fileURLToPath(
            new URL('../src/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/core$/,
          replacement: fileURLToPath(
            new URL('../src/core/index.ts', import.meta.url),
          ),
        },
        {
          find: /^@printstack\/print-studio\/vue$/,
          replacement: fileURLToPath(new URL('../src/vue.ts', import.meta.url)),
        },
        {
          find: '/@sdk-release',
          replacement: fileURLToPath(new URL('../dist/es', import.meta.url)),
        },
        {
          find: '/@sdk',
          replacement: fileURLToPath(new URL('../src', import.meta.url)),
        },
      ],
      dedupe: ['vue', 'pinia', 'vue-i18n'],
    },
  }),
)
