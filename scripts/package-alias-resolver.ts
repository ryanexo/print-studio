import { isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url))

/**
 * 根据导入文件所在的工作区包解析其源码别名。
 *
 * @param source - 模块导入标识。
 * @param importer - 导入文件的绝对路径。
 * @returns 解析后的绝对路径；导入不适用时返回 `undefined`。
 * @example
 * ```ts
 * const target = resolvePackageAlias('@/core', importer)
 * ```
 */
export function resolvePackageAlias(
  source: string,
  importer: string,
): string | undefined {
  if (!source.startsWith('@/') || !isAbsolute(importer)) {
    return
  }

  const [directory, packageName] = relative(workspaceRoot, importer).split(sep)
  if (!packageName || !['apps', 'packages'].includes(directory)) {
    return
  }

  const sourceRoot = resolve(workspaceRoot, directory, packageName, 'src')
  const target = resolve(sourceRoot, source.slice(2))
  const sourceRelative = relative(sourceRoot, target)
  if (
    sourceRelative === '..' ||
    sourceRelative.startsWith(`..${sep}`) ||
    isAbsolute(sourceRelative)
  ) {
    throw new Error(`Package alias escapes source root: ${source}`)
  }
  return target
}
