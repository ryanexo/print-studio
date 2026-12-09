import type { PrintClientOptions } from './types'

export function createCredentialStore({
  account,
  storage,
  url,
}: PrintClientOptions) {
  const key = `@printstack/bridge:${JSON.stringify([url, account])}`
  // undefined 表示尚未读取，null 表示本实例没有凭据。
  let token: null | string | undefined

  function fromStorage<T>(
    operation: (store: StorageAccess) => T,
  ): T | undefined {
    try {
      const store = storage === undefined ? globalThis.localStorage : storage
      return store ? operation(store) : undefined
    } catch {
      return undefined
    }
  }

  return {
    clear(rejected: string) {
      if (token === rejected) {
        token = null
      }
      fromStorage((store) => {
        if (store.getItem(key) === rejected) {
          store.removeItem(key)
        }
      })
    },
    read() {
      if (token === undefined) {
        token = fromStorage((store) => store.getItem(key)) ?? null
      }
      return token
    },
    write(value: string) {
      token = value
      fromStorage((store) => store.setItem(key, value))
    },
  }
}

type StorageAccess = NonNullable<PrintClientOptions['storage']>
