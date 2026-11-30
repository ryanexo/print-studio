import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

import { packageAliasPlugin } from '../../scripts/package-alias.ts'

const envFile = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(envFile)) {
  loadEnvFile(envFile)
}

export default defineConfig({
  base: '/example/',
  build: {
    emptyOutDir: true,
    outDir: '../../dist/example',
  },
  plugins: [packageAliasPlugin(), tailwindcss(), vue()],
  resolve: { tsconfigPaths: true },
  server: {
    host: '127.0.0.1',
    port: 5189,
    proxy: {
      '/api': `http://127.0.0.1:${process.env.EXAMPLE_API_PORT ?? 14310}`,
    },
    strictPort: true,
  },
})
