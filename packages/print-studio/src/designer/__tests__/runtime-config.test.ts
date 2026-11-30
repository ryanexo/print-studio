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
  it('keeps workers opt-in with independent defaults', () => {
    const first = createRuntimeConfig()
    first.rendering.worker = true
    expect(createRuntimeConfig().rendering.worker).toBe(false)
    expect(useEditorStore().config.data.rendering.worker).toBe(false)
  })

  it('merges configuration atomically and rejects invalid values', () => {
    const { config } = useEditorStore()
    config.configure({ rendering: { workerTimeoutMs: 1000 } })
    config.configure({ rendering: { worker: true } })
    expect(config.data.rendering).toEqual({
      imageLoadTimeoutMs: 15000,
      worker: true,
      workerTimeoutMs: 1000,
    })
    expect(() =>
      config.configure({ rendering: { workerTimeoutMs: 0 } }),
    ).toThrow()
    expect(config.data.rendering.workerTimeoutMs).toBe(1000)
    config.reset()
    expect(config.data).toEqual(createRuntimeConfig())
  })

  it('accepts a shared image loading timeout', () => {
    const config = useEditorStore().config
    config.configure({ rendering: { imageLoadTimeoutMs: 100 } })
    expect(config.data.rendering.imageLoadTimeoutMs).toBe(100)
    expect(() =>
      config.configure({ rendering: { imageLoadTimeoutMs: 0 } }),
    ).toThrow()
    expect(config.data.rendering.imageLoadTimeoutMs).toBe(100)
  })

  it('emits config actions without changing the document or history', () => {
    const store = useEditorStore()
    const original = JSON.stringify(store.document.data)
    const bus = new TypedEventBus<DesignerEventMap>()
    const listener = vi.fn()
    const off = bus.on('*', listener)
    const dispose = bindStoreEvents(store, bus)
    store.config.configure({ rendering: { worker: true } })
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
    expect(store.config.data.rendering.worker).toBe(true)
    dispose()
    off()
  })
})
