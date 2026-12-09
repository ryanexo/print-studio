/** 客户端管理的数据库、产物目录和一次性导入标记。 */
export const storageNames = {
  artifacts: 'artifacts',
  jobs: 'print-jobs.sqlite',
  portableImport: '.portable-data-imported',
  settings: 'settings.sqlite',
  tls: 'tls',
  trust: 'trust.sqlite',
} as const

/** 主数据库及 SQLite 可能使用的伴随文件。 */
export function databaseFiles(name: string): string[] {
  return [name, `${name}-wal`, `${name}-shm`, `${name}-journal`]
}
