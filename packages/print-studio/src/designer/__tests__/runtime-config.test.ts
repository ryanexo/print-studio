// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DesignerEventMap } from '../../core/events'

import { TypedEventBus } from '../../core/events'
import { createRuntimeConfig } from '../../core/runtime-config'
import { registerBuiltinElements } from '../../elements'
import { bindStoreEvents } from '../events/store-event-bindings'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  registerBuiltinElements()
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  disposePinia(pinia)
})

describe('runtime configuration', () => {
  it('keeps image loading defaults independent', () => {
    const first = createRuntimeConfig()
    const second = createRuntimeConfig()
    first.rendering.imageLoadTimeoutMs = 1000
    expect(second.rendering.imageLoadTimeoutMs).toBe(15000)
  })

  it('merges configuration atomically and rejects invalid values', () => {
    const { config } = useEditorStore()
    config.configure({ rendering: { imageLoadTimeoutMs: 1000 } })
    expect(config.data.rendering.imageLoadTimeoutMs).toBe(1000)
    expect(() =>
      config.configure({ rendering: { imageLoadTimeoutMs: 0 } }),
    ).toThrow()
    expect(config.data.rendering.imageLoadTimeoutMs).toBe(1000)
    config.reset()
    expect(config.data).toEqual(createRuntimeConfig())
  })

  it('emits config actions without changing the document or history', () => {
    const store = useEditorStore()
    const original = JSON.stringify(store.document.data)
    const bus = new TypedEventBus<DesignerEventMap>()
    const listener = vi.fn()
    const off = bus.on('*', listener)
    const dispose = bindStoreEvents(store, bus)
    store.config.configure({ rendering: { imageLoadTimeoutMs: 1000 } })
    expect(listener).toHaveBeenCalledWith(
      'action:config.configure',
      expect.objectContaining({ name: 'config.configure' }),
    )
    expect(listener).not.toHaveBeenCalledWith(
      'history:pushed',
      expect.anything(),
    )
    expect(JSON.stringify(store.document.data)).toBe(original)
    store.document.create()
    store.history.undo()
    expect(store.config.data.rendering.imageLoadTimeoutMs).toBe(1000)
    dispose()
    off()
  })
})
