import { describe, expect, it, vi } from 'vitest'

import { rectElement } from '../../elements/definitions/rect-element'
import { cloneElementDefinition, ElementRegistry } from '../element-registry'

describe('element registry', () => {
  it('restores the original definition after scopes are released out of order', () => {
    const registry = new ElementRegistry()
    registry.register(rectElement)
    const notify = vi.fn()
    registry.subscribe(notify)

    const first = cloneElementDefinition(rectElement, { label: 'First' })
    const second = cloneElementDefinition(rectElement, { label: 'Second' })
    const releaseFirst = registry.registerScoped(first, true)
    const releaseSecond = registry.registerScoped(second, true)
    expect(registry.get(rectElement.type)).toBe(second)
    expect(notify).toHaveBeenCalledTimes(2)

    releaseFirst()
    expect(registry.get(rectElement.type)).toBe(second)
    expect(notify).toHaveBeenCalledTimes(2)

    releaseSecond()
    expect(registry.get(rectElement.type)).toBe(rectElement)
    expect(notify).toHaveBeenCalledTimes(3)
  })

  it('keeps a tool enabled until its last scope is released', () => {
    const registry = new ElementRegistry()
    const definition = cloneElementDefinition(rectElement, {
      toolEnabled: false,
    })
    registry.register(definition)
    const notify = vi.fn()
    registry.subscribe(notify)
    expect(registry.listCreatable()).toEqual([])

    const releaseFirst = registry.enableTool(definition.type)
    const releaseSecond = registry.enableTool(definition.type)
    expect(registry.listCreatable()).toEqual([definition])
    expect(notify).toHaveBeenCalledTimes(1)

    releaseFirst()
    releaseFirst()
    expect(registry.listCreatable()).toEqual([definition])
    expect(notify).toHaveBeenCalledTimes(1)

    releaseSecond()
    expect(registry.listCreatable()).toEqual([])
    expect(registry.get(definition.type)).toBe(definition)
    expect(notify).toHaveBeenCalledTimes(2)
  })

  it('clones a frozen definition without evaluating its label', () => {
    const readLabel = vi.fn(() => 'Live label')
    const definition = Object.freeze({
      ...rectElement,
      get label() {
        return readLabel()
      },
    })
    const clone = cloneElementDefinition(definition, { order: 42 })
    expect(clone.order).toBe(42)
    expect(definition.order).not.toBe(42)
    expect(readLabel).not.toHaveBeenCalled()
    expect(clone.label).toBe('Live label')
    expect(readLabel).toHaveBeenCalledOnce()
  })
})
