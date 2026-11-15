import { afterEach, describe, expect, it, vi } from 'vitest'

import { SilentException } from '@/components/error-fallback/exceptions/SilentException'
import { createEditorContext } from '@/designer/context/editor-context'
import { useDocumentActions } from '@/designer/services/document-actions'
import { downloadBlob, downloadText } from '@/designer/services/file-service'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import { HtmlParser } from '@/parser/html/html-parser'

registerBuiltinElements()

vi.mock('@/designer/services/file-service', () => {
  return { downloadBlob: vi.fn(), downloadText: vi.fn(), printHtml: vi.fn() }
})

const contexts: ReturnType<typeof createEditorContext>[] = []
afterEach(() => {
  for (const ctx of contexts.splice(0)) {
    ctx.dispose?.()
  }
  vi.restoreAllMocks()
  vi.useRealTimers()
})
function setup() {
  const ctx = createEditorContext()
  contexts.push(ctx)
  return ctx
}
describe('export progress controls', () => {
  it.each(['html', 'pdf'] as const)(
    'shows 100% for 1000ms before downloading %s and closing',
    async (format) => {
      vi.useFakeTimers()
      const ctx = setup()
      const store = ctx.store()
      const execution = { backend: 'main' as const, durationMs: 0 }
      vi.spyOn(store.rendering, 'html').mockResolvedValue({
        execution,
        html: '<html></html>',
        warnings: [],
      })
      vi.spyOn(store.rendering, 'pdf').mockResolvedValue({
        blob: new Blob(),
        execution,
        warnings: [],
      })
      const download = format === 'html' ? downloadText : downloadBlob
      vi.mocked(download).mockClear()
      const actions = useDocumentActions(ctx)
      const pending =
        format === 'html' ? actions.exportHtml() : actions.exportPdf()
      await vi.advanceTimersByTimeAsync(0)
      expect(store.ui.exportDialog?.completed).toBe(true)
      expect(download).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(999)
      expect(store.ui.exportDialog?.completed).toBe(true)
      expect(download).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await pending
      expect(download).toHaveBeenCalledOnce()
      expect(store.ui.exportDialog).toBeNull()
    },
  )

  it('keeps controls out of the export menu and resets minimized state for each task', () => {
    const ctx = setup()
    const store = ctx.store()
    expect(ctx.commands.byGroup('export').map((command) => command.id)).toEqual(
      ['export.html', 'export.pdf'],
    )
    for (const id of ['export.pause', 'export.resume', 'export.cancel']) {
      expect(ctx.commands.has(id)).toBe(true)
    }
    store.ui.openExportDialog('html')
    store.ui.minimizeExportDialog(true)
    expect(store.ui.exportDialog).toEqual({
      completed: false,
      format: 'html',
      minimized: true,
    })
    store.ui.finishExportDialog()
    expect(store.ui.exportDialog).toBeNull()
    store.ui.openExportDialog('pdf')
    expect(store.ui.exportDialog).toEqual({
      completed: false,
      format: 'pdf',
      minimized: false,
    })
  })

  it.each(['resume', 'cancel', 'abort'] as const)(
    'releases a paused export on %s',
    async (action) => {
      const ctx = setup()
      const store = ctx.store()
      let reachedCheckpoint = false
      let continued = false
      vi.spyOn(HtmlParser.prototype, 'parse').mockImplementation(
        async (_document, options) => {
          store.rendering.pause()
          options?.onProgress?.({ completed: 2, stage: 'render', total: 8 })
          reachedCheckpoint = true
          await options?.waitIfPaused?.()
          options?.signal?.throwIfAborted()
          continued = true
          return '<html></html>'
        },
      )
      const controller = new AbortController()
      const pending = store.rendering.html(store.document.data, {}, undefined, {
        signal: controller.signal,
      })
      const settled = pending.then(
        (value) => value,
        (error) => error,
      )
      await vi.waitFor(() => expect(reachedCheckpoint).toBe(true))
      expect(store.rendering.progress).toEqual({
        completed: 2,
        stage: 'render',
        total: 8,
      })
      expect(continued).toBe(false)
      if (action === 'abort') {
        controller.abort()
      } else {
        store.rendering[action]()
      }
      const result = await settled
      expect(continued).toBe(action === 'resume')
      if (action === 'cancel') {
        expect(result).toBeInstanceOf(SilentException)
      }
      if (action === 'abort') {
        expect(result).toMatchObject({ name: 'AbortError' })
      }
      expect(store.rendering.active).toBe(false)
      expect(store.rendering.paused).toBe(false)
    },
  )
})
