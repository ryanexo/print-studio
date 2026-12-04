import { Decimal } from 'decimal.js'
import SuperJSON from 'superjson'

type StorageBackend = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>

const codec = new SuperJSON()
codec.registerCustom<Decimal, string>(
  {
    deserialize: (value) => new Decimal(value),
    isApplicable: Decimal.isDecimal,
    serialize: (value) => value.toJSON(),
  },
  'decimal.js',
)

export const storageSerializer = {
  deserialize<T>(value: string): T {
    return codec.parse<T>(value)
  },
  serialize(value: unknown): string {
    return codec.stringify(value)
  },
}

function resolveBackend(namespace: string): StorageBackend {
  try {
    const backend = window.localStorage
    const key = `${namespace}:probe:${Math.random()}`
    backend.setItem(key, '')
    backend.removeItem(key)
    return backend
  } catch {
    const entries = new Map<string, string>()
    return {
      getItem: (key) => entries.get(key) ?? null,
      removeItem: (key) => void entries.delete(key),
      setItem: (key, value) => void entries.set(key, value),
    }
  }
}

export function createStorage(
  namespace: string,
  backend = resolveBackend(namespace),
) {
  const keyFor = (key: string) => `${namespace}:${key}`
  const serialized = {
    getItem: (key: string) => backend.getItem(keyFor(key)),
    setItem: (key: string, value: string) =>
      backend.setItem(keyFor(key), value),
  }

  return {
    get<T = unknown>(key: string): null | T {
      const value = serialized.getItem(key)
      if (value === null) {
        return null
      }
      try {
        return storageSerializer.deserialize<T>(value) ?? null
      } catch {
        return null
      }
    },
    serialized,
    set(key: string, value: unknown): void {
      serialized.setItem(key, storageSerializer.serialize(value))
    },
  }
}

export const storage = createStorage('printstack-example')
