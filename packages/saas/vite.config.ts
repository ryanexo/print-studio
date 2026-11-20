import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/index.ts', fileName: 'index', formats: ['es'] },
    rolldownOptions: {
      external: (id) =>
        id === 'es-toolkit' || id.startsWith('@printstack/print-studio'),
    },
  },
})
