import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// vendor 独立构建：产出固定文件名 `vendor/pg-vendor.js`（ESM、依赖全内联），
// 供 playground/runner.html 经 import map 加载真实 print-studio 产物。
// 必须在 playground 主构建之后执行（emptyOutDir: false，避免相互清空）。
export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    lib: {
      entry: fileURLToPath(new URL('./vendor-entry.ts', import.meta.url)),
      formats: ['es'],
      fileName: () => 'pg-vendor.js',
    },
    outDir: fileURLToPath(
      new URL(
        mode === 'development'
          ? '../public/playground/vendor'
          : '../../dist/docs/playground/vendor',
        import.meta.url,
      ),
    ),
    emptyOutDir: false,
    chunkSizeWarningLimit: 12000,
  },
}))
