import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  artifactPaths,
  createArtifactStore,
} from '../main/infrastructure/storage/artifact-store'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function workspace() {
  const directory = mkdtempSync(join(tmpdir(), 'print-artifacts-'))
  directories.push(directory)
  const root = join(directory, 'artifacts')
  const outside = join(directory, 'outside')
  mkdirSync(outside)
  return { outside, root, store: createArtifactStore(root) }
}

/** 创建符号链接；当前平台不允许时跳过该用例。 */
function link(target: string, path: string, type: 'dir' | 'file'): boolean {
  try {
    symlinkSync(target, path, type === 'dir' ? 'junction' : 'file')
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') {
      return false
    }
    throw error
  }
}

describe('artifact store', () => {
  it('writes, reads and removes artifacts under the controlled root', () => {
    const { root, store } = workspace()
    const path = artifactPaths.attempt('job-1', 'attempt-1')
    expect(store.write(path, Buffer.from('pdf'))).toBe(path)
    expect(store.read(path)?.toString()).toBe('pdf')
    expect(store.read(artifactPaths.attempt('job-1', 'missing'))).toBeNull()
    store.removeJob('job-1')
    expect(existsSync(join(root, 'jobs', 'job-1'))).toBe(false)
    expect(() => store.removeJob('job-1')).not.toThrow()
  })

  it.each([
    '../escape.pdf',
    'jobs/../../escape.pdf',
    '/absolute.pdf',
    'jobs/\u0000.pdf',
    '',
  ])('rejects the path %j', (path) => {
    const { store } = workspace()
    expect(() => store.write(path, Buffer.from(''))).toThrow(RangeError)
    expect(() => store.read(path)).toThrow(RangeError)
    expect(() => store.remove(path)).toThrow(RangeError)
  })

  it.each(['..', '.', 'a/b', 'a\\b', 'line\nbreak', ''])(
    'rejects the path segment %j',
    (segment) => {
      expect(() => artifactPaths.attempt(segment, 'attempt')).toThrow(
        RangeError,
      )
      expect(() => artifactPaths.snapshot('input', segment)).toThrow(RangeError)
    },
  )

  it('refuses to write or delete through a directory link that leaves the root', () => {
    const { outside, root, store } = workspace()
    mkdirSync(join(root, 'jobs'), { recursive: true })
    if (!link(outside, join(root, 'jobs', 'job-1'), 'dir')) {
      return
    }
    writeFileSync(join(outside, 'keep.txt'), 'keep')
    expect(() =>
      store.write(artifactPaths.attempt('job-1', 'a'), Buffer.from('x')),
    ).toThrow('Artifact path escapes artifact root')
    expect(() => store.removeJob('job-1')).toThrow(
      'Artifact path escapes artifact root',
    )
    expect(readdirSync(outside)).toEqual(['keep.txt'])
  })

  it('refuses to read or overwrite a file link that leaves the root', () => {
    const { outside, root, store } = workspace()
    const secret = join(outside, 'secret.txt')
    writeFileSync(secret, 'secret')
    mkdirSync(join(root, 'snapshots'), { recursive: true })
    const path = artifactPaths.snapshot('input', 'hash')
    if (!link(secret, join(root, path), 'file')) {
      return
    }
    expect(() => store.read(path)).toThrow(
      'Artifact path escapes artifact root',
    )
    expect(() => store.write(path, Buffer.from('x'))).toThrow(
      'Artifact path escapes artifact root',
    )
  })

  it('leaves no temporary file behind when the atomic rename fails', () => {
    const { root, store } = workspace()
    const path = artifactPaths.attempt('job-1', 'attempt-1')
    // 目标位置是非空目录时 rename 失败，临时文件必须被清理。
    mkdirSync(join(root, path, 'occupied'), { recursive: true })
    expect(() => store.write(path, Buffer.from('pdf'))).toThrow()
    expect(
      readdirSync(join(root, 'jobs', 'job-1')).filter((name) =>
        name.endsWith('.tmp'),
      ),
    ).toEqual([])
  })
})
