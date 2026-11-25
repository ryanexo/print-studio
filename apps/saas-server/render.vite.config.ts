import { defineConfig } from 'vite'

import { packageAliasPlugin } from '../../scripts/package-alias.ts'

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: '../../dist/server-render',
    rolldownOptions: { input: 'render.html' },
  },
  plugins: [packageAliasPlugin()],
  resolve: { tsconfigPaths: true },
})
