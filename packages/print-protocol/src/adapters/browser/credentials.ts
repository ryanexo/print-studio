import type { CredentialStore } from '../../sdk/client/types.js'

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
