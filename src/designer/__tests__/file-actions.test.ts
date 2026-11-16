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
