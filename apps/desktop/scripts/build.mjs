import vue from '@vitejs/plugin-vue'
import { createPublicKey } from 'node:crypto'
import { copyFile, readFile, rm } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import semver from 'semver'
import { build } from 'vite'

const { engines } = JSON.parse(
  await readFile(new URL('../../../package.json', import.meta.url), 'utf8'),
)
if (!semver.satisfies(process.version, engines.node)) {
  throw new Error(
    `Desktop build requires Node.js ${engines.node}; found ${process.version}`,
  )
}

const updatePublicKey = process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY ?? ''
if (updatePublicKey) {
  const bytes = Buffer.from(updatePublicKey, 'base64')
  if (
    bytes.toString('base64') !== updatePublicKey ||
    createPublicKey({ format: 'der', key: bytes, type: 'spki' })
      .asymmetricKeyType !== 'ed25519'
  ) {
    throw new Error(
      'PRINT_STUDIO_UPDATE_PUBLIC_KEY must be an Ed25519 SPKI public key encoded in Base64',
    )
  }
}

await rm(new URL('../dist', import.meta.url), { force: true, recursive: true })
await build()
await copyFile(
  new URL('../assets/icon.png', import.meta.url),
  new URL('../dist/icon.png', import.meta.url),
)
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
    define: {
      __PRINT_STUDIO_UPDATE_PUBLIC_KEY__: JSON.stringify(
        name === 'main' ? updatePublicKey : '',
      ),
    },
    plugins: [vue()],
    resolve: { conditions: ['node', 'production'] },
  })
}
