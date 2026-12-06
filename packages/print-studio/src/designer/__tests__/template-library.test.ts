import { describe, expect, it, vi } from 'vitest'

import { DesignerException } from '../../core/errors'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { createBlankDocument, createDesigner } from '../../index'
import { createEditorContext } from '../context/editor-context'
import { TemplateLibraryRegistry } from '../template-library/registry'
import { createRemoteTemplateProvider } from '../template-library/remote-provider'

registerBuiltinElements()

describe('template library providers', () => {
  it('uses template providers before mounting and respects explicit document snapshots', async () => {
    const studio = createDesigner({ storage: false })
    const document = createBlankDocument()
    document.name = 'External document'
    const create = vi.fn(async () => {})
    const update = vi.fn(async () => {})
    const remove = vi.fn(async () => {})
    const entry = {
      id: 'entry',
      load: () => document,
      name: 'Entry',
      remove,
      update,
    }
    const provider = {
      create,
      id: 'test',
      list: () => [entry],
      title: () => 'Test',
    }
    try {
      expect(studio.templateLibrary.get('builtin')).toBeDefined()
      const unregister = studio.templateLibrary.register(provider)
      const snapshot = await studio.templateLibrary.load('test', 'entry')
      expect(snapshot).toEqual(document)
      expect(snapshot).not.toBe(document)
      await studio.templateLibrary.create('test', document)
      await studio.templateLibrary.update(entry, document)
      expect(create).toHaveBeenCalledWith(document)
      expect(update).toHaveBeenCalledWith(document)
      expect(create.mock.calls).toHaveLength(1)
      await studio.templateLibrary.apply(entry)
      expect(studio.document.data.name).toBe(document.name)
      await studio.templateLibrary.remove(entry)
      expect(remove).toHaveBeenCalledOnce()
      unregister()
      expect(studio.templateLibrary.get('test')).toBeUndefined()
    } finally {
      studio.dispose()
    }
  })

  it('preserves landscape dimensions when applying the builtin welcome template', async () => {
    const ctx = createEditorContext()
    try {
      const catalog = await ctx.templateLibrary.collect()
      const entry = catalog.sections[0].entries[0]
      await ctx.commands.execute('templateLibrary.apply', entry)

      const document = ctx.store().document.data
      expect(document.pages[0]).toMatchObject({ height: 210, width: 297 })
      expect(document.templates?.[0].page).toMatchObject({
        height: 210,
        width: 297,
      })
    } finally {
      ctx.dispose?.()
    }
  })

  it('preserves registration order and isolates title and listing failures', async () => {
    const registry = new TemplateLibraryRegistry()
    let finishFirst: () => void = () => {}
    const firstReady = new Promise<void>((resolve) => {
      finishFirst = resolve
    })
    registry.register({
      id: 'first',
      async list() {
        await firstReady
        return []
      },
      title: () => 'First',
    })
    registry.register({ id: 'second', list: () => [], title: () => 'Second' })
    const failure = new Error('Provider failed')
    registry.register({
      id: 'broken-title',
      list: () => [],
      title() {
        throw failure
      },
    })
    registry.register({
      id: 'broken-list',
      list() {
        throw failure
      },
      title: () => 'Broken list',
    })

    const pending = registry.collect()
    finishFirst()
    const catalog = await pending

    expect(catalog.sections.map((section) => section.providerId)).toEqual([
      'first',
      'second',
    ])
    expect(catalog.failures).toEqual([
      { error: failure, providerId: 'broken-title', title: 'broken-title' },
      { error: failure, providerId: 'broken-list', title: 'Broken list' },
    ])
  })

  it('restores overridden providers without removing later registrations', () => {
    const registry = new TemplateLibraryRegistry()
    const original = { id: 'shared', list: () => [], title: () => 'Original' }
    const override = { ...original, title: () => 'Override' }
    const disposeOriginal = registry.register(original)
    const disposeOverride = registry.register(override)

    expect(registry.get('shared')).toBe(override)
    disposeOverride()
    expect(registry.get('shared')).toBe(original)
    const disposeLater = registry.register(override)
    disposeOriginal()
    expect(registry.get('shared')).toBe(override)
    disposeLater()
    expect(registry.list()).toEqual([])
  })

  it('loads remote documents lazily and wraps request errors as domain failures', async () => {
    const requests: string[] = []
    const failure = new Error('Network failed')
    const provider = createRemoteTemplateProvider({
      async fetcher(url) {
        requests.push(url)
        if (requests.length > 1) {
          throw failure
        }

        return new Response(
          JSON.stringify({
            templates: [
              { id: 'remote', name: 'Remote', url: './document.json' },
            ],
          }),
        )
      },
      id: 'remote',
      manifestUrl: 'https://example.com/templates/manifest.json',
      title: () => 'Remote',
    })

    const entries = await provider.list()
    expect(requests).toEqual(['https://example.com/templates/manifest.json'])
    const entry = entries[0]
    expect(entry).toBeDefined()
    await expect(entry.load()).rejects.toBeInstanceOf(DesignerException)
    await expect(entry.load()).rejects.toMatchObject({ cause: failure })
    expect(requests[1]).toBe('https://example.com/templates/document.json')
  })
})
