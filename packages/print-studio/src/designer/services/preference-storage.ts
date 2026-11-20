import type { PreferenceStorage } from '@/designer-types'

export class PreferenceStorageRegistry implements PreferenceStorage {
  #backends: PreferenceStorage[] = []

  constructor(private readonly fallback?: PreferenceStorage) {}

  get(key: string): null | string {
    return (this.#backends.at(-1) ?? this.fallback)?.get(key) ?? null
  }

  register(storage: PreferenceStorage): () => void {
    this.#backends.push(storage)
    return () => {
      const index = this.#backends.indexOf(storage)
      if (index >= 0) {
        this.#backends.splice(index, 1)
      }
    }
  }

  set(key: string, value: string): void {
    const storage = this.#backends.at(-1) ?? this.fallback
    storage?.set(key, value)
  }
}
