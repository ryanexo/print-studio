import { spawn } from 'node:child_process'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream, lstatSync } from 'node:fs'
import { mkdir, open, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

import type { StagedInstaller } from '../../services/desktop-update'

/** 从构建时预置的 SPKI 公钥建立离线验签器；不接收对端提供的密钥。 */
export function createUpdateVerifier(publicKey: string) {
  const bytes = Buffer.from(publicKey, 'base64')
  if (bytes.toString('base64') !== publicKey) {
    throw new Error('离线升级公钥格式无效')
  }
  const key = createPublicKey({ format: 'der', key: bytes, type: 'spki' })
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('离线升级公钥必须为 Ed25519')
  }
  return (manifest: string, signature: string): boolean =>
    verify(
      null,
      Buffer.from(manifest, 'utf8'),
      key,
      Buffer.from(signature, 'base64'),
    )
}

/** 在宿主管理的目录内创建唯一暂存槽，进程重启时删除已使用或遗留的包。 */
export async function openUpdateStaging(
  userData: string,
  report: (error: unknown) => void,
): Promise<() => Promise<StagedInstaller>> {
  const directory = join(userData, 'offline-update')
  // 仅清理固定子目录中的固定文件，不递归删除构建或用户提供的路径。
  try {
    await removeStaged(directory)
  } catch (error) {
    // 旧安装器可能尚未退出；下次创建暂存槽时重试，不覆盖正在执行的文件。
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      (error.code !== 'EBUSY' && error.code !== 'EPERM')
    ) {
      throw error
    }
    report(error)
  }
  return async () => {
    await removeStaged(directory)
    await mkdir(directory, { mode: 0o700 })
    return stageInstaller(directory)
  }
}

const installerName = 'PrintStudio-Update.exe'

/** 删除槽中唯一保留的程序；拒绝经替换的目录或意外的其他内容。 */
async function removeStaged(directory: string): Promise<void> {
  const info = lstatSync(directory, { throwIfNoEntry: false })
  if (!info) {
    return
  }
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('离线升级暂存目录无效')
  }
  await rm(join(directory, installerName), { force: true })
  await rmdir(directory)
}

/** 分块落盘，并从磁盘重新计算完整内容的哈希；不保留整个安装包于内存。 */
function stageInstaller(directory: string): StagedInstaller {
  const file = join(directory, installerName)
  return {
    async append(bytes, offset) {
      const handle = await open(file, offset === 0 ? 'wx' : 'r+', 0o600)
      try {
        let written = 0
        while (written < bytes.length) {
          const { bytesWritten } = await handle.write(
            bytes,
            written,
            bytes.length - written,
            offset + written,
          )
          if (bytesWritten === 0) {
            throw new Error('无法写入离线安装包')
          }
          written += bytesWritten
        }
      } finally {
        await handle.close()
      }
    },
    async check(manifest, signal) {
      const hash = createHash('sha512')
      let length = 0
      for await (const bytes of createReadStream(file, { signal })) {
        length += bytes.length
        if (length > manifest.size) {
          return false
        }
        hash.update(bytes)
      }
      return length === manifest.size && hash.digest('hex') === manifest.sha512
    },
    async launch() {
      // 已验证的固定本地路径；NSIS 自行处理已有安装位置和必要的 UAC 提示。
      const process = spawn(file, ['--updated'], {
        cwd: directory,
        detached: true,
        stdio: 'ignore',
      })
      await new Promise<void>((resolve, reject) => {
        process.once('error', reject)
        process.once('spawn', resolve)
      })
      process.unref()
    },
    async remove() {
      await removeStaged(directory)
    },
  }
}
