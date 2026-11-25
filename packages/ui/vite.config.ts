import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: {
        components: fileURLToPath(
          new URL('./src/components.ts', import.meta.url),
        ),
        index: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      },
      formats: ['es'],
    },
    rolldownOptions: {
      external: (id) =>
        ['@vueuse/core', 'es-toolkit', 'tdesign-vue-next', 'vue'].some(
          (name) => id === name || id.startsWith(`${name}/`),
        ),
    },
  },
  oxc: { jsx: { importSource: 'vue', runtime: 'automatic' } },
  plugins: [vue()],
})
