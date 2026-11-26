import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** 打开 SQLite 文件，并在建表或准备语句失败时释放句柄。 */
export function openDatabase<T>(
  path: string,
  initialize: (database: DatabaseSync) => T,
): T {
  mkdirSync(dirname(path), { recursive: true })
  const database = new DatabaseSync(path)
  try {
    return initialize(database)
  } catch (error) {
    try {
      database.close()
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        '初始化和关闭数据库失败',
        { cause: cleanupError },
      )
    }
    throw error
  }
}
