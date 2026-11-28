import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'

import type { JobStore } from '../../main/core/job-model'
import type { JobStoreOptions } from '../../main/infrastructure/storage/job-store'

import { openJobStore } from '../../main/infrastructure/storage/job-store'

const opened: { directory: string; store: JobStore }[] = []

afterEach(() => {
  for (const { directory, store } of opened.splice(0)) {
    store.close()
    rmSync(directory, { force: true, recursive: true })
  }
})

/** 在临时目录打开真实的任务存储，测试结束后关闭并删除。 */
export function createTestJobStore(options: JobStoreOptions = {}): JobStore & {
  directory: string
  path: string
} {
  const directory = mkdtempSync(join(tmpdir(), 'print-jobs-'))
  const path = join(directory, 'print-jobs.sqlite')
  const store = openJobStore(path, options)
  let closed = false
  const handle = {
    ...store,
    close() {
      if (!closed) {
        closed = true
        store.close()
      }
    },
    directory,
    path,
  }
  opened.push({ directory, store: handle })
  return handle
}
