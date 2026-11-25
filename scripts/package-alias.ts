import type { Plugin } from 'vite'

import { resolvePackageAlias } from './package-alias-resolver.ts'

/**
 * 创建工作区包内 `@/` 源码别名的 Vite 解析插件。
 *
 * @returns Vite 解析插件。
 * @example
 * ```ts
 * defineConfig({ plugins: [packageAliasPlugin()] })
 * ```
 */
export function packageAliasPlugin(): Plugin {
  return {
    enforce: 'pre',
    name: 'workspace-package-alias',
    resolveId(source, importer) {
      if (!importer) {
        return
      }
      const target = resolvePackageAlias(source, importer.split('?')[0])
      if (!target) {
        return
      }
      return this.resolve(target, importer, { skipSelf: true })
    },
  }
}
