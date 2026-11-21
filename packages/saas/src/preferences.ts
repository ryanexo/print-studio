import type { PreferenceStorage } from '@printstack/print-studio'

import type { SaasClient } from './types'

export function createSaasPreferenceStorage(
  client: SaasClient,
  initial: Record<string, string>,
  onError: (error: unknown) => void,
): PreferenceStorage & {
  activate(): void
  deactivate(): void
  dispose(): void
} {
  const values = { ...initial }
  const confirmed = { ...initial }
  const queues = new Map<string, Promise<void>>()
  const intents = new Map<string, symbol>()
  let disposed = false
  let active = true
  let generation = 0

  function restoreConfirmed(key: string): void {
    intents.delete(key)
    if (confirmed[key] === undefined) {
      delete values[key]
    } else {
      values[key] = confirmed[key]
    }
  }

  return {
    activate() {
      if (!disposed) {
        active = true
      }
    },
    deactivate() {
      active = false
      generation++
      for (const key of queues.keys()) {
        restoreConfirmed(key)
      }
    },
    dispose() {
      disposed = true
      active = false
      generation++
    },
    get(key) {
      return values[key] ?? null
    },
    set(key, value) {
      if (
        disposed ||
        !active ||
        (values[key] === value && (!queues.has(key) || intents.has(key)))
      ) {
        return
      }
      values[key] = value
      const intent = Symbol(key)
      intents.set(key, intent)
      const currentGeneration = generation
      const previous = queues.get(key) ?? Promise.resolve()
      const operation = previous
        .then(async () => {
          if (!disposed && active && generation === currentGeneration) {
            await client.setPreference(key, value)
            if (disposed) {
              return
            }
            confirmed[key] = value
            if (!intents.has(key) || intents.get(key) === intent) {
              values[key] = value
            }
            if (intents.get(key) === intent) {
              intents.delete(key)
            }
          }
        })
        .catch((error: unknown) => {
          if (!disposed) {
            if (intents.get(key) === intent) {
              restoreConfirmed(key)
            }
            onError(error)
          }
        })
        .finally(() => {
          if (queues.get(key) === operation) {
            queues.delete(key)
          }
        })
      queues.set(key, operation)
    },
  }
}
