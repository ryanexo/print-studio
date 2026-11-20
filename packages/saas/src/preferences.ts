import type { PreferenceStorage } from '@printstack/print-studio'

import type { SaasClient } from './types'

export function createSaasPreferenceStorage(
  client: SaasClient,
  initial: Record<string, string>,
  onError: (error: unknown) => void,
): PreferenceStorage & { dispose(): void } {
  const values = { ...initial }
  const queues = new Map<string, Promise<void>>()
  let disposed = false
  return {
    dispose() {
      disposed = true
      queues.clear()
    },
    get(key) {
      return values[key] ?? null
    },
    set(key, value) {
      if (disposed || values[key] === value) {
        return
      }
      values[key] = value
      const previous = queues.get(key) ?? Promise.resolve()
      const operation = previous
        .then(() => {
          if (!disposed) {
            return client.setPreference(key, value)
          }
        })
        .catch((error: unknown) => {
          if (!disposed) {
            onError(error)
          }
        })
      queues.set(key, operation)
    },
  }
}
