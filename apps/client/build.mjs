import vue from '@vitejs/plugin-vue'
import { rm } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { build } from 'vite'

import { packageAliasPlugin } from '../../scripts/package-alias.ts'

await rm(new URL('./dist', import.meta.url), { force: true, recursive: true })
await build()
for (const [name, entry] of [
  ['main', 'src/main/main.ts'],
  ['preload', 'src/preload/index.ts'],
  ['dialog-preload', 'src/preload/dialog.ts'],
  ['page-preload', 'src/preload/page.ts'],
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
        external: (id) => id === 'electron' || isBuiltin(id),
      },
      target: 'node22',
    },
    configFile: false,
    plugins: [packageAliasPlugin(), vue()],
    resolve: { conditions: ['node', 'production'], tsconfigPaths: true },
  })
}
