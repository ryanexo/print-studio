import { rm } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { build } from 'vite'

await rm(new URL('./dist', import.meta.url), { force: true, recursive: true })
await build()
for (const entry of ['main', 'preload']) {
  await build({
    build: {
      emptyOutDir: false,
      lib: {
        entry: `src/main/${entry}.ts`,
        fileName: () => `${entry}.cjs`,
        formats: ['cjs'],
      },
      outDir: 'dist',
      rolldownOptions: {
        external: (id) => id === 'electron' || isBuiltin(id),
      },
      target: 'node22',
    },
    configFile: false,
    resolve: { conditions: ['node', 'production'] },
  })
}
