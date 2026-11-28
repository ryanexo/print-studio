import vue from '@vitejs/plugin-vue'
import { rm } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { build } from 'vite'

await rm(new URL('../dist', import.meta.url), { force: true, recursive: true })
await build()
for (const [name, entry] of [
  ['main', 'src/main/main.ts'],
  ['preload', 'src/preload/index.ts'],
  ['page-preload', 'src/preload/page.ts'],
  ['preview-preload', 'src/preload/preview.ts'],
]) {
  await build({
    build: {
      emptyOutDir: false,
      lib: {
        entry,
        fileName: () => `${name}.cjs`,
        formats: ['cjs'],
      },
      outDir: 'dist',
      rolldownOptions: {
        // 原生模块需从 node_modules 加载预编译二进制，不能打入包内。
        external: (id) =>
          id === 'electron' || id === 'better-sqlite3' || isBuiltin(id),
      },
      target: 'node22',
    },
    configFile: false,
    plugins: [vue()],
    resolve: { conditions: ['node', 'production'], tsconfigPaths: true },
  })
}
