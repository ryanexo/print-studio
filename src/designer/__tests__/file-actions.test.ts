import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createEditorContext } from '@/designer/context/editor-context'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

registerBuiltinElements()

const contexts: ReturnType<typeof createEditorContext>[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) {
    ctx.dispose?.()
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('file open command', () => {
  it.each(['success', 'invalid', 'readError', 'abort', 'cancel'] as const)(
    'waits for %s and preserves the command outcome',
    async (outcome) => {
      const ctx = createEditorContext()
      contexts.push(ctx)
      const reader = {
        error: new Error('Read failed'),
        onabort: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
        onload: undefined as (() => void) | undefined,
        readAsText: vi.fn(),
        result:
          outcome === 'invalid'
            ? '{'
            : JSON.stringify(ctx.store().document.getDocument()),
      }
      vi.stubGlobal(
        'FileReader',
        class {
          constructor() {
            return reader
          }
        },
      )
      const click = vi
        .spyOn(HTMLInputElement.prototype, 'click')
        .mockImplementation(() => {})
      const completed = vi.fn()
      const pending = ctx.commands.execute('file.open').then(completed)
      const input = click.mock.contexts[0]
      const settled = pending.then(
        () => undefined,
        (error: unknown) => error,
      )
      expect(input).toBeDefined()
      expect(completed).not.toHaveBeenCalled()
      if (!(input instanceof HTMLInputElement)) {
        throw new Error('Missing file input')
      }
      if (outcome === 'cancel') {
        input.dispatchEvent(new Event('cancel'))
      } else {
        Object.defineProperty(input, 'files', {
          value: [new File(['{}'], 'document.json')],
        })
        input.dispatchEvent(new Event('change'))
        await flushPromises()
        expect(completed).not.toHaveBeenCalled()
        if (outcome === 'readError') {
          reader.onerror?.()
        } else if (outcome === 'abort') {
          reader.onabort?.()
        } else {
          reader.onload?.()
        }
      }
      const failure = await settled
      if (outcome === 'success' || outcome === 'cancel') {
        expect(failure).toBeUndefined()
        expect(completed).toHaveBeenCalledOnce()
      } else {
        expect(failure).toMatchObject({ name: 'DesignerException' })
        expect(completed).not.toHaveBeenCalled()
        if (outcome === 'readError') {
          expect(failure).toMatchObject({ cause: reader.error })
        }
      }
    },
  )
})

describe('file new command', () => {
  it('creates an empty document without confirmation', async () => {
    const ctx = createEditorContext()
    contexts.push(ctx)
    ctx.store().document.create()
    await ctx.commands.execute('file.new')

    expect(ctx.store().ui.activeDialog.name).toBeNull()
    expect(ctx.store().document.data.pages[0].elements).toHaveLength(0)
  })

  it.each(['page', 'template', 'evenPage'] as const)(
    'confirms when %s contains an element and preserves content on cancellation',
    async (location) => {
      const ctx = createEditorContext()
      contexts.push(ctx)
      const store = ctx.store()
      store.document.create()
      const node = store.element.add('rect')
      if (!node) {
        throw new Error('Missing element')
      }
      if (location !== 'page') {
        const template = store.template.create()
        store.element.removeIds([node.id])
        if (location === 'template') {
          template.page.elements.push(node)
        } else {
          template.evenPage = { ...template.page, elements: [node] }
        }
      } else {
        store.page.add(100, 100)
      }
      store.history.commit()
      const before = store.document.getDocument()
      const onNew = vi.fn()
      const off = ctx.events.on('document:new', onNew)

      await ctx.commands.execute('file.new')
      expect(store.ui.activeDialog.name).toBe('new-document')
      store.ui.closeDialog()
      expect(store.document.getDocument()).toEqual(before)
      expect(onNew).not.toHaveBeenCalled()

      await ctx.commands.execute('file.new')
      expect(store.ui.activeDialog.name).toBe('new-document')
      await ctx.commands.execute('document.create')
      expect(store.ui.activeDialog.name).toBeNull()
      expect(store.document.data.pages).toHaveLength(1)
      expect(store.document.data.pages[0].elements).toHaveLength(0)
      expect(onNew).toHaveBeenCalledOnce()
      store.history.undo()
      const restored = store.document.data
      if (location === 'page') {
        expect(restored.pages[0].elements).toHaveLength(1)
      } else {
        const template = restored.templates?.find(
          (item) => item.id === before.templates?.at(-1)?.id,
        )
        expect(
          location === 'template'
            ? template?.page.elements
            : template?.evenPage?.elements,
        ).toHaveLength(1)
      }
      off()
    },
  )
})
