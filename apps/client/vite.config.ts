import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

import { packageAliasPlugin } from '../../scripts/package-alias.ts'

export default defineConfig({
  base: './',
  build: {
    emptyOutDir: false,
    outDir: 'dist/ui',
    rolldownOptions: {
      input: {
        dialog: fileURLToPath(new URL('./dialog.html', import.meta.url)),
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        'page-theme': fileURLToPath(
          new URL('./src/renderer/entries/page-theme.ts', import.meta.url),
        ),
        render: fileURLToPath(new URL('./render.html', import.meta.url)),
      },
      output: {
        assetFileNames(asset) {
          if (asset.names.includes('page-theme.css')) {
            return 'window-theme.css'
          }
          return 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
  oxc: { jsx: { importSource: 'vue', runtime: 'automatic' } },
  plugins: [packageAliasPlugin(), vue(), tailwindcss()],
  resolve: { tsconfigPaths: true },
})
