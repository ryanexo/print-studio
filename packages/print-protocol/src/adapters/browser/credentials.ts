import type {
  CredentialStore,
  PendingSubmissionStore,
} from '@/sdk/client/types.js'

import { isRecord } from '@/protocol/decode.js'

/** 浏览器凭据存储所需的同步 `Storage` 子集。可用来注入 `sessionStorage` 或测试替身。 */
export type BrowserStorage = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>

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

/** 保存待确认的提交标识，与同一地址的配对凭据使用同一存储。 */
export function createBrowserPendingSubmissions(
  url: string,
  storage?: BrowserStorage,
): PendingSubmissionStore | undefined {
  if (!storage && typeof window === 'undefined') {
    return undefined
  }

  function keyFor(trustId: string): string {
    return `print-studio:pending-submissions:${JSON.stringify([url, trustId])}`
  }

  const store: PendingSubmissionStore = {
    read(trustId) {
      const value: unknown = JSON.parse(
        (storage ?? window.localStorage).getItem(keyFor(trustId)) ?? '[]',
      )
      if (!Array.isArray(value)) {
        throw new Error('Invalid pending print submissions')
      }
      return value.map((entry: unknown) => {
        if (
          !isRecord(entry) ||
          typeof entry.createdAt !== 'number' ||
          !Number.isSafeInteger(entry.createdAt) ||
          typeof entry.idempotencyKey !== 'string' ||
          entry.idempotencyKey.length < 1 ||
          entry.idempotencyKey.length > 128 ||
          typeof entry.printerName !== 'string' ||
          entry.printerName.length < 1 ||
          entry.printerName.length > 512
        ) {
          throw new Error('Invalid pending print submission')
        }
        return {
          createdAt: entry.createdAt,
          idempotencyKey: entry.idempotencyKey,
          printerName: entry.printerName,
        }
      })
    },
    remove(trustId, idempotencyKey) {
      const entries = store
        .read(trustId)
        .filter((entry) => entry.idempotencyKey !== idempotencyKey)
      if (entries.length === 0) {
        ;(storage ?? window.localStorage).removeItem(keyFor(trustId))
      } else {
        ;(storage ?? window.localStorage).setItem(
          keyFor(trustId),
          JSON.stringify(entries),
        )
      }
    },
    write(trustId, entry) {
      const entries = store.read(trustId)
      if (
        !entries.some((saved) => saved.idempotencyKey === entry.idempotencyKey)
      ) {
        ;(storage ?? window.localStorage).setItem(
          keyFor(trustId),
          JSON.stringify([...entries, entry]),
        )
      }
    },
  }
  return store
}
