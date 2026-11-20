import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/example/',
  build: {
    emptyOutDir: true,
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
  },
  plugins: [tailwindcss(), vue()],
  resolve: {
    alias: [
      {
        find: /^@printstack\/print-studio\/designer$/,
        replacement: fileURLToPath(
          new URL('../dist/lib/designer.js', import.meta.url),
        ),
      },
      {
        find: /^@printstack\/print-studio\/printer$/,
        replacement: fileURLToPath(
          new URL('../dist/lib/printer.js', import.meta.url),
        ),
      },
      {
        find: /^@printstack\/print-studio$/,
        replacement: fileURLToPath(
          new URL('../dist/lib/index.js', import.meta.url),
        ),
      },
    ],
  },
  root: fileURLToPath(new URL('./frontend', import.meta.url)),
  server: {
    host: '127.0.0.1',
    port: 5189,
    proxy: {
      '/api': `http://127.0.0.1:${process.env.EXAMPLE_API_PORT ?? 4310}`,
    },
    strictPort: true,
  },
})
