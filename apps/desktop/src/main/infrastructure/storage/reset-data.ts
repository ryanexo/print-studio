import {
  lstatSync,
  realpathSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

import { databaseFiles, storageNames } from './data-layout'

/** 删除客户端管理的存储，不删除用户选中的目录或导出文件。 */
export function removeClientData(userData: string): void {
  const root = realpathSync(userData)
  try {
    writeFileSync(join(root, storageNames.portableImport), '', { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error
    }
  }
  const paths = [
    ...[storageNames.settings, storageNames.trust, storageNames.jobs].flatMap(
      databaseFiles,
    ),
    'preferences.json',
    'connection.json',
    storageNames.artifacts,
    storageNames.tls,
  ]
  for (const name of paths) {
    rmSync(join(root, name), {
      force: true,
      recursive: name === storageNames.artifacts || name === storageNames.tls,
    })
  }
  const logs = join(root, 'logs')
  if (lstatSync(logs, { throwIfNoEntry: false })?.isDirectory()) {
    try {
      rmdirSync(logs)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOTEMPTY' && code !== 'ENOENT') {
        throw error
      }
    }
  }
}
