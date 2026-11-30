import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { describe, expect, it } from 'vitest'

import { packageAliasPlugin } from '../vite-plugins/package-alias'
import { resolvePackageAlias } from '../vite-plugins/package-alias-resolver'

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url))

describe('package alias resolution', () => {
  it('uses the importer package for each source alias', () => {
    const clientImporter = resolve(workspaceRoot, 'apps/desktop/src/main.ts')
    const studioImporter = resolve(
      workspaceRoot,
      'packages/print-studio/src/index.ts',
    )

    expect(resolvePackageAlias('@/core/example', clientImporter)).toBe(
      resolve(workspaceRoot, 'apps/desktop/src/core/example'),
    )
    expect(resolvePackageAlias('@/core/example', studioImporter)).toBe(
      resolve(workspaceRoot, 'packages/print-studio/src/core/example'),
    )
    expect(
      resolvePackageAlias('@/core/example', 'virtual:module'),
    ).toBeUndefined()
  })

  it('rejects aliases that escape the package source root', () => {
    const importer = resolve(workspaceRoot, 'apps/desktop/src/main.ts')

    expect(() => resolvePackageAlias('@/../other', importer)).toThrow(
      'Package alias escapes source root',
    )
  })

  it('resolves aliases from distinct packages through Vite', async () => {
    const server = await createServer({
      appType: 'custom',
      configFile: false,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      plugins: [packageAliasPlugin()],
      root: workspaceRoot,
      server: { middlewareMode: true, watch: { ignored: ['**'] } },
    })

    try {
      const client = await server.pluginContainer.resolveId(
        '@/shared/contracts',
        resolve(workspaceRoot, 'apps/desktop/src/main/main.ts'),
      )
      const studio = await server.pluginContainer.resolveId(
        '@/core/bem',
        resolve(workspaceRoot, 'packages/print-studio/src/index.ts'),
      )

      expect(client?.id.replaceAll('\\', '/')).toBe(
        resolve(
          workspaceRoot,
          'apps/desktop/src/shared/contracts.ts',
        ).replaceAll('\\', '/'),
      )
      expect(studio?.id.replaceAll('\\', '/')).toBe(
        resolve(
          workspaceRoot,
          'packages/print-studio/src/core/bem.ts',
        ).replaceAll('\\', '/'),
      )
    } finally {
      await server.close()
    }
  }, 15_000)
})
