import { describe, expect, it, vi } from 'vitest'

import {
  cloneElementDefinition,
  ElementRegistry,
} from '@/core/element-registry'
import { rectElement } from '@/elements/definitions/rect-element'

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

  it('attaches previews to the current registration without extending its lifetime', () => {
    const registry = new ElementRegistry()
    const definition = Object.freeze(cloneElementDefinition(rectElement))
    const releaseElement = registry.registerScoped(definition)
    const preview = {}
    const notify = vi.fn()
    registry.subscribe(notify)

    const releasePreview = registry.registerPreview(definition.type, preview)
    expect(registry.get(definition.type)?.previewComponent).toBe(preview)
    expect(registry.list()[0]).toBe(registry.get(definition.type))
    expect(definition.previewComponent).toBeUndefined()

    releaseElement()
    expect(registry.get(definition.type)).toBeUndefined()
    expect(registry.list()).toEqual([])
    const replacement = cloneElementDefinition(rectElement, { label: 'New' })
    const releaseReplacement = registry.registerScoped(replacement)
    releasePreview()
    releasePreview()
    expect(registry.get(definition.type)).toBe(replacement)
    expect(registry.get(definition.type)?.previewComponent).toBeUndefined()
    expect(notify).toHaveBeenCalledTimes(3)
    releaseReplacement()
  })

  it('restores only the preview owned by the restored element registration', () => {
    const registry = new ElementRegistry()
    const first = cloneElementDefinition(rectElement)
    registry.register(first)
    const firstPreview = {}
    const releaseFirstPreview = registry.registerPreview(
      first.type,
      firstPreview,
    )
    const second = cloneElementDefinition(rectElement, { label: 'Replacement' })
    const releaseSecond = registry.registerScoped(second, true)
    const secondPreview = {}
    const releaseSecondPreview = registry.registerPreview(
      second.type,
      secondPreview,
    )
    expect(registry.get(first.type)?.previewComponent).toBe(secondPreview)

    releaseFirstPreview()
    expect(registry.get(first.type)?.previewComponent).toBe(secondPreview)
    releaseSecond()
    expect(registry.get(first.type)).toBe(first)
    releaseSecondPreview()
    expect(registry.get(first.type)).toBe(first)

    const releaseRestored = registry.registerPreview(first.type, firstPreview)
    const releaseIgnored = registry.registerPreview(first.type, {})
    releaseIgnored()
    expect(registry.get(first.type)?.previewComponent).toBe(firstPreview)
    releaseRestored()
    expect(registry.get(first.type)).toBe(first)
  })

  it('adds preview metadata to a frozen definition without evaluating its label', () => {
    const readLabel = vi.fn(() => 'Live label')
    const definition = Object.freeze({
      ...rectElement,
      get label() {
        return readLabel()
      },
    })
    const preview = {}

    const clone = cloneElementDefinition(definition, {
      previewComponent: preview,
    })
    expect(clone.previewComponent).toBe(preview)
    expect(definition.previewComponent).toBeUndefined()
    expect(readLabel).not.toHaveBeenCalled()
    expect(clone.label).toBe('Live label')
    expect(readLabel).toHaveBeenCalledOnce()
  })
})
