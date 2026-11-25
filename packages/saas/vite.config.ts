import { defineConfig } from 'vite'

import { packageAliasPlugin } from '../../scripts/package-alias.ts'

export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/index.ts', fileName: 'index', formats: ['es'] },
    rolldownOptions: {
      external: (id) =>
        id === 'es-toolkit' || id.startsWith('@printstack/print-studio'),
    },
  },
  plugins: [packageAliasPlugin()],
  resolve: { tsconfigPaths: true },
})
