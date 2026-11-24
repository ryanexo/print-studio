import type { CredentialStore } from './types.js'

/** 管理本实例的凭据缓存及可选持久存储。 */
export function createCredentials(
  store: CredentialStore | undefined,
  report: (error: unknown) => void,
) {
  let loaded = false
  let token: string | undefined

  return {
    clear() {
      loaded = true
      token = undefined

      try {
        store?.clear()
      } catch (error) {
        report(error)
      }
    },
    read() {
      if (!loaded) {
        loaded = true
        try {
          token = store?.read()
        } catch (error) {
          report(error)
        }
      }

      return token
    },
    write(value: string): boolean {
      loaded = true
      token = value
      if (!store) {
        return false
      }

      try {
        store.write(value)
        return true
      } catch (error) {
        report(error)
        return false
      }
    },
  }
}
