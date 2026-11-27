import type {
  CredentialStore,
  PendingSubmission,
  PendingSubmissionStore,
} from '@/sdk/client/types.js'

import { isRecord } from '@/protocol/decode.js'
import { createErrorReporter } from '@/sdk/diagnostics.js'

/** 浏览器凭据存储所需的同步 `Storage` 子集。 */
export type BrowserStorage = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>

/** 待确认标识需要枚举存储键。可注入 `sessionStorage` 或测试替身。 */
export type BrowserPendingStorage = BrowserStorage &
  Pick<Storage, 'key' | 'length'>

/** 使用按连接地址索引的浏览器存储保存配对凭据。 */
export function createBrowserCredentials(
  url: string,
  storage?: BrowserStorage,
): CredentialStore | undefined {
  if (!storage && typeof window === 'undefined') {
    return undefined
  }
  const key = `print-studio:desktop-token:${url}`
  function getStorage(): BrowserStorage {
    return storage ?? window.localStorage
  }
  return {
    clear() {
      getStorage().removeItem(key)
    },
    read() {
      return getStorage().getItem(key) ?? undefined
    },
    write(token) {
      getStorage().setItem(key, token)
    },
  }
}

function decodePendingSubmission(
  value: unknown,
  key: string,
): PendingSubmission {
  if (
    !isRecord(value) ||
    typeof value.createdAt !== 'number' ||
    !Number.isSafeInteger(value.createdAt) ||
    typeof value.idempotencyKey !== 'string' ||
    value.idempotencyKey.length < 1 ||
    value.idempotencyKey.length > 128 ||
    JSON.stringify(value.idempotencyKey) !== key ||
    typeof value.printerName !== 'string' ||
    value.printerName.length < 1 ||
    value.printerName.length > 512
  ) {
    throw new Error('Invalid pending print submission')
  }
  return {
    createdAt: value.createdAt,
    idempotencyKey: value.idempotencyKey,
    printerName: value.printerName,
  }
}

/** 按地址、信任和提交键独立保存待确认标识；读取时报告并跳过损坏的条目。 */
export function createBrowserPendingSubmissions(
  url: string,
  storage?: BrowserPendingStorage,
  onError?: (error: unknown) => void,
): PendingSubmissionStore | undefined {
  if (!storage && typeof window === 'undefined') {
    return undefined
  }
  const report = createErrorReporter(onError)

  function prefixFor(trustId: string): string {
    return `print-studio:pending-submission:${JSON.stringify([url, trustId])}:`
  }

  function keyFor(trustId: string, idempotencyKey: string): string {
    return prefixFor(trustId) + JSON.stringify(idempotencyKey)
  }

  return {
    read(trustId) {
      const target = storage ?? window.localStorage
      const prefix = prefixFor(trustId)
      const entries: PendingSubmission[] = []
      const keys = new Set<string>()
      for (let index = 0; index < target.length; index += 1) {
        const key = target.key(index)
        if (key?.startsWith(prefix)) {
          keys.add(key)
        }
      }
      for (const key of keys) {
        const value = target.getItem(key)
        if (value === null) {
          continue
        }
        try {
          entries.push(
            decodePendingSubmission(
              JSON.parse(value),
              key.slice(prefix.length),
            ),
          )
        } catch {
          report(new Error('Invalid pending print submission'))
        }
      }
      return entries
    },
    remove(trustId, idempotencyKey) {
      const target = storage ?? window.localStorage
      target.removeItem(keyFor(trustId, idempotencyKey))
    },
    write(trustId, entry) {
      const target = storage ?? window.localStorage
      const key = keyFor(trustId, entry.idempotencyKey)
      const value = target.getItem(key)
      if (value !== null) {
        try {
          decodePendingSubmission(
            JSON.parse(value),
            JSON.stringify(entry.idempotencyKey),
          )
          return
        } catch {
          report(new Error('Invalid pending print submission'))
        }
      }
      target.setItem(key, JSON.stringify(entry))
    },
  }
}
