import {
  cpSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { databaseFiles, storageNames } from './data-layout'

const databases = [
  [storageNames.settings, 'settings'],
  [storageNames.trust, 'trusted_clients'],
  [storageNames.jobs, 'print_jobs'],
] as const

/** 仅识别包含客户端表的数据库，同名非 SQLite 文件不会被导入。 */
function hasTable(path: string, table: string): boolean {
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
    return false
  }
  const database = new DatabaseSync(path, { readOnly: true })
  try {
    return Boolean(
      database
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(table),
    )
  } catch (error) {
    if (error instanceof Error && 'errcode' in error && error.errcode === 26) {
      return false
    }
    throw error
  } finally {
    database.close()
  }
}

/** 定位旧便携版目录中由客户端创建的数据库、伴随文件和任务产物。 */
function portableDataFiles(directory: string): string[] {
  return databases.flatMap(([name, table]) => {
    if (!hasTable(join(directory, name), table)) {
      return []
    }
    const files = databaseFiles(name).filter((file) =>
      lstatSync(join(directory, file), { throwIfNoEntry: false })?.isFile(),
    )
    if (
      name === storageNames.jobs &&
      lstatSync(join(directory, storageNames.artifacts), {
        throwIfNoEntry: false,
      })?.isDirectory()
    ) {
      files.push(storageNames.artifacts)
    }
    return files
  })
}

/** 将旧便携版资料导入空白用户数据目录，不修改启动器目录中的原件。 */
export function migratePortableData(
  userData: string,
  executable?: string,
): void {
  if (!executable) {
    return
  }
  mkdirSync(userData, { recursive: true })
  const target = realpathSync(userData)
  const source = realpathSync(dirname(executable))
  if (relative(source, target) === '') {
    return
  }
  if (
    [
      ...databases.flatMap(([name]) => databaseFiles(name)),
      storageNames.artifacts,
      storageNames.portableImport,
    ].some((name) => lstatSync(join(target, name), { throwIfNoEntry: false }))
  ) {
    return
  }
  const files = portableDataFiles(source)
  if (files.length === 0) {
    return
  }
  const copied: string[] = []
  try {
    for (const file of files) {
      const origin = join(source, file)
      const destination = join(target, file)
      const targetInsideSource = relative(origin, target)
      if (
        !isAbsolute(targetInsideSource) &&
        targetInsideSource !== '..' &&
        !targetInsideSource.startsWith(`..${sep}`)
      ) {
        throw new Error('用户数据目录不能位于旧便携版产物目录内')
      }
      copied.push(destination)
      cpSync(origin, destination, {
        errorOnExist: true,
        filter: (entry) => !lstatSync(entry).isSymbolicLink(),
        force: false,
        recursive: true,
      })
    }
    writeFileSync(join(target, storageNames.portableImport), '', {
      flag: 'wx',
    })
  } catch (error) {
    const cleanupErrors: unknown[] = []
    for (const destination of copied) {
      try {
        rmSync(destination, { force: true, recursive: true })
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError)
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, '便携版导入回滚失败', {
        cause: error,
      })
    }
    throw error
  }
}
