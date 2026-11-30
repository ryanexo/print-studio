import type { PrintClientOptions } from './types'

export function createCredentialStore({
  account,
  storage,
  url,
}: PrintClientOptions) {
  const key = `@printstack/bridge:${JSON.stringify([url, account])}`
  let token = fromStorage((store) => store.getItem(key)) ?? undefined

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
    clear() {
      token = undefined
      fromStorage((store) => store.removeItem(key))
    },
    read() {
      token ??= fromStorage((store) => store.getItem(key)) ?? undefined
      return token
    },
    write(value: string) {
      token = value
      fromStorage((store) => store.setItem(key, value))
    },
  }
}

type StorageAccess = NonNullable<PrintClientOptions['storage']>
