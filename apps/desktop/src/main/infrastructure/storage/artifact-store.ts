import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, normalize, relative, sep } from 'node:path'
import { v7 as uuidv7 } from 'uuid'

/** 文件产物存储；所有路径均相对于受控的产物根目录，使用 `/` 分隔。 */
export interface ArtifactStore {
  /** 读取产物；文件不存在时返回 null。 */
  read(relativePath: string): Buffer | null
  /** 删除单个产物；不存在时忽略。 */
  remove(relativePath: string): void
  /** 删除任务的全部渲染产物。 */
  removeJob(jobId: string): void
  /** 原子写入产物并返回相对路径；写入失败时不留下临时文件。 */
  write(relativePath: string, content: Buffer): string
}

/** 产物在根目录下的布局。 */
export const artifactPaths = {
  attempt: (jobId: string, attemptId: string, format: 'html' | 'pdf' = 'pdf') =>
    `jobs/${segment(jobId)}/${segment(attemptId)}.${format === 'html' ? 'json' : 'pdf'}`,
  job: (jobId: string) => `jobs/${segment(jobId)}`,
  snapshot: (kind: string, hash: string) =>
    `snapshots/${segment(kind)}-${segment(hash)}.json`,
}

/** 在受控根目录保存打印产物，拒绝路径穿越及指向根目录外的符号链接。 */
export function createArtifactStore(root: string): ArtifactStore {
  mkdirSync(root, { recursive: true })
  const artifactRoot = realpathSync(root)

  function resolve(relativePath: string): string {
    if (
      !relativePath ||
      isAbsolute(relativePath) ||
      relativePath.includes('\u0000')
    ) {
      throw new RangeError('Artifact path must be relative')
    }
    const candidate = normalize(join(artifactRoot, relativePath))
    assertInside(candidate)
    return candidate
  }

  function assertInside(path: string): void {
    const escaped = relative(artifactRoot, path)
    if (
      !escaped ||
      escaped === '..' ||
      escaped.startsWith(`..${sep}`) ||
      isAbsolute(escaped)
    ) {
      throw new RangeError('Artifact path escapes artifact root')
    }
  }

  /** 已存在的路径按真实位置校验，阻止通过符号链接写出根目录。 */
  function assertRealInside(path: string): void {
    if (existsSync(path)) {
      assertInside(realpathSync(path))
    }
  }

  return {
    read(relativePath) {
      const target = resolve(relativePath)
      try {
        assertInside(realpathSync(target))
        return readFileSync(target)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return null
        }
        throw error
      }
    },
    remove(relativePath) {
      const target = resolve(relativePath)
      if (dirname(target) !== artifactRoot) {
        assertRealInside(dirname(target))
      }
      rmSync(target, { force: true })
    },
    removeJob(jobId) {
      const target = resolve(artifactPaths.job(jobId))
      assertRealInside(target)
      rmSync(target, { force: true, recursive: true })
    },
    write(relativePath, content) {
      const target = resolve(relativePath)
      const parent = dirname(target)
      let ancestor = parent
      while (ancestor !== artifactRoot && !existsSync(ancestor)) {
        ancestor = dirname(ancestor)
      }
      if (ancestor !== artifactRoot) {
        assertRealInside(ancestor)
      }
      mkdirSync(parent, { recursive: true })
      if (parent !== artifactRoot) {
        assertRealInside(parent)
      }
      assertRealInside(target)
      const temporary = `${target}.${uuidv7()}.tmp`
      try {
        writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 })
        renameSync(temporary, target)
      } catch (error) {
        rmSync(temporary, { force: true })
        throw error
      }
      return relativePath
    },
  }
}

/** 校验单个路径段，避免 ID 中的分隔符或控制字符改变目录结构。 */
function segment(value: string): string {
  if (
    !value ||
    value === '.' ||
    value === '..' ||
    /[/\\]/u.test(value) ||
    Array.from(value).some((char) => char.charCodeAt(0) < 0x20)
  ) {
    throw new RangeError('Invalid artifact path segment')
  }
  return value
}
