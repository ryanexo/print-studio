import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'

import { createStorage, storage, storageSerializer } from '../src/core/storage'

describe('namespaced storage', () => {
  it('isolates keys by namespace', () => {
    const entries = new Map<string, string>()
    const backend = {
      getItem: (key: string) => entries.get(key) ?? null,
      removeItem: (key: string) => void entries.delete(key),
      setItem: (key: string, value: string) => void entries.set(key, value),
    }
    const first = createStorage('storage-test-first', backend)
    const second = createStorage('storage-test-second', backend)

    expect(first.get('locale')).toBeNull()
    first.set('locale', 'zh-CN')
    second.set('locale', 'en-US')

    expect(first.get('locale')).toBe('zh-CN')
    entries.set('storage-test-first:locale', 'invalid JSON')
    expect(first.get('locale')).toBeNull()
    expect(second.get('locale')).toBe('en-US')
  })

  it('preserves non-JSON types, including Decimal precision, without browser storage', () => {
    const date = new Date('2026-01-01T00:00:00Z')
    const amount = new Decimal('123456789.123456789123456789')
    storage.set('config', {
      amount,
      date,
      ids: new Set([1n]),
      missing: undefined,
    })

    const result = storage.get<{ amount: Decimal; date: Date }>('config')
    expect(result).toEqual({
      amount,
      date,
      ids: new Set([1n]),
      missing: undefined,
    })
    expect(result?.amount).toBeInstanceOf(Decimal)
    expect(result?.amount.toJSON()).toBe(amount.toJSON())
    expect(result?.date).toBeInstanceOf(Date)
  })

  it('shares the namespace and serializer with string-based adapters', () => {
    const state = { sidebarCollapsed: true }
    storage.serialized.setItem('layout', storageSerializer.serialize(state))
    expect(storage.get('layout')).toEqual(state)

    storage.set('locale', 'zh-CN')
    expect(storage.serialized.getItem('locale')).toBe(
      storageSerializer.serialize('zh-CN'),
    )
  })
})
