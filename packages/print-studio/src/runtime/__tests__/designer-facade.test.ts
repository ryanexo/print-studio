// @vitest-environment jsdom
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { watchEffect } from 'vue'

import type { Designer } from '../..'

import { createDesigner, createErrorRuntime } from '../..'
import { createSeedDocument } from '../../core/document-model'
import { getDesignerContext } from '../../designer/facade/bindings'
import { getElementPreview } from '../../designer/services/element-previews'

const studios: Designer[] = []

function createStudio(options: Parameters<typeof createDesigner>[0] = {}) {
  const studio = createDesigner(options)
  studios.push(studio)
  return studio
}

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  vi.restoreAllMocks()
})

describe('public designer facade', () => {
  it('shows feedback through the UI store and emits toast events', () => {
    const studio = createStudio()
    const listener = vi.fn()
    const off = studio.events.on('toast:shown', listener)

    studio.toast('Information')
    studio.toast('Saved', 'success')
    studio.toast('Failed', 'error')

    const feedback = [
      { kind: 'info', text: 'Information' },
      { kind: 'success', text: 'Saved' },
      { kind: 'error', text: 'Failed' },
    ]
    const { toasts } = getDesignerContext(studio).store().ui
    expect(toasts).toMatchObject(feedback)
    expect(listener.mock.calls).toEqual(feedback.map((item) => [item]))
    off()

    studio.dispose()
    expect(() => studio.toast('After disposal')).toThrow('disposed')
  })

  it('reads a non-null active page without changing the document or history', () => {
    const studio = createStudio()
    const snapshot = studio.export.json()
    const canUndo = studio.history.canUndo
    const listener = vi.fn()
    const off = studio.events.on('*', listener)
    const page = studio.page.active
    expectTypeOf(page).toEqualTypeOf<ReturnType<Designer['page']['create']>>()
    expectTypeOf<Designer['page']>().not.toHaveProperty('ensure')
    expect(studio.page).not.toHaveProperty('ensure')
    expect(studio.page.active.id).toBe(page.id)
    expect(listener).not.toHaveBeenCalled()
    off()
    expect(studio.export.json()).toBe(snapshot)
    expect(studio.history.canUndo).toBe(canUndo)
    studio.dispose()
    expect(() => studio.page.active).toThrow('disposed')
  })

  it('keeps active page, id and index consistent during synchronous transitions', () => {
    const studio = createStudio()
    const store = getDesignerContext(studio).store()
    const observations: string[] = []
    const stop = watchEffect(
      () => {
        const active = studio.page.active
        expect(store.page.activeId).toBe(active.id)
        expect(store.page.list[store.page.activeIndex]?.id).toBe(active.id)
        expect(active.data).toBeDefined()
        observations.push(active.id)
      },
      { flush: 'sync' },
    )
    try {
      const first = studio.page.active
      const second = studio.page.create({ id: 'second' })
      studio.page.remove(second)
      expect(studio.page.active.id).toBe(first.id)
      studio.history.undo()
      studio.page.setActive(second)
      studio.history.redo()
      expect(studio.page.active.id).toBe(first.id)
      studio.page.remove(first)
      expect(studio.page.active.id).toBe(first.id)
      const listener = vi.fn()
      const off = studio.events.on('page:activated', listener)
      store.page.setActive('missing')
      expect(studio.page.active.id).toBe(first.id)
      expect(listener).not.toHaveBeenCalled()
      off()
      const replacement = studio.document.data
      replacement.pages[0].id = 'replacement'
      studio.document.load(replacement)
      expect(studio.page.active.id).toBe('replacement')
      studio.document.create()
      expect(studio.page.active.data).toBeDefined()
      expect(observations).toContain('replacement')
      expect(observations).toContain('second')
    } finally {
      stop()
    }
  })

  it('rejects empty factory documents before replacing state or history', () => {
    const factory = vi.fn(() => createSeedDocument())
    const studio = createStudio({ createDocument: factory })
    const empty = { ...createSeedDocument(), pages: [] }
    expect(() => createStudio({ createDocument: () => empty })).toThrow()
    const snapshot = studio.export.json()
    const activeId = studio.page.active.id
    const canUndo = studio.history.canUndo
    factory.mockReturnValue(empty)
    expect(() => studio.document.create()).toThrow()
    expect(() => studio.document.load(empty)).toThrow()
    expect(() =>
      getDesignerContext(studio).store().document.beginTemporary(empty),
    ).toThrow()
    expect(studio.export.json()).toBe(snapshot)
    expect(studio.page.active.id).toBe(activeId)
    expect(studio.history.canUndo).toBe(canUndo)
  })

  it('exposes design operations without the editor context or UI plugins', () => {
    const studio = createStudio()
    expectTypeOf<Designer>().not.toHaveProperty('context')
    expectTypeOf<Designer>().not.toHaveProperty('execute')
    expect(studio).not.toHaveProperty('context')
    expect(studio).not.toHaveProperty('execute')
    expect(studio).not.toHaveProperty('elements')
    expect(studio.events).not.toHaveProperty('emit')
    const context = getDesignerContext(studio)
    expect(context.plugins.list()).toEqual([
      'builtin:events',
      'builtin:domain-commands',
      'builtin:follow-layout',
      'builtin:template-library',
    ])
    expect(context.commands.get('file.print')).toBeUndefined()
    expect(
      getElementPreview(context.elements, context.elements.get('text')),
    ).toBeUndefined()
  })

  it('designs, exports and reloads a document through the root entry', async () => {
    const studio = createStudio()
    const page = studio.page.active
    if (!page) {
      throw new Error('Missing initial page')
    }
    studio.dataSource.upsert({
      key: 'order',
      label: 'Order',
      sampleData: { number: 'SAMPLE' },
      schema: [],
      type: 'object',
    })
    const element = page.elements.add({
      props: { text: 'Order {{ order.number }}' },
      type: 'text',
    })
    const createElement = vi.spyOn(document, 'createElement')
    const sample = await studio.export.html()
    expect(sample.html).toContain('Order SAMPLE')
    expect(
      createElement.mock.calls.some(([tag]) => tag === 'a' || tag === 'iframe'),
    ).toBe(false)
    const actual = await studio.toHTML({ order: { number: 'ACTUAL' } })
    expect(actual.html).toContain('Order ACTUAL')
    expect(element.data?.props.text).toBe('Order {{ order.number }}')
    const copy = createStudio()
    copy.document.loadJson(studio.export.json())
    expect(copy.page.active?.elements.get(element.id)?.data?.props.text).toBe(
      'Order {{ order.number }}',
    )
    const reloaded = await copy.toHTML({ order: { number: 'RELOADED' } })
    expect(reloaded.html).toContain('Order RELOADED')
    page.elements.remove(element)
    studio.history.undo()
    expect(element.data).toBeDefined()
  })

  it('uses custom parsers for artifact exports and reports errors without UI rules', async () => {
    const errors = createErrorRuntime()
    const capture = vi.spyOn(errors, 'capture')
    const blob = new Blob(['pdf'], { type: 'application/pdf' })
    const parse = vi.fn(async () => blob)
    const studio = createStudio({
      errors,
      parsers: [{ id: 'pdf', label: 'Custom', parse }],
    })
    const result = await studio.export.pdf()
    expect(result.blob).toBe(blob)
    expect(parse).toHaveBeenCalledOnce()
    expect(() => studio.document.loadJson('{')).toThrow()
    expect(capture).toHaveBeenCalledOnce()
    expect(getDesignerContext(studio).store().ui.toasts).toEqual([])
  })

  it('removes the early browser preview shell when disposed', async () => {
    let finish: (html: string) => void = () => {}
    const studio = createStudio({
      parsers: [
        {
          id: 'html',
          label: 'Delayed',
          parse: () =>
            new Promise<string>((resolve) => {
              finish = resolve
            }),
        },
      ],
    })
    const output = getDesignerContext(studio).output
    if (!output) {
      throw new Error('Missing browser output')
    }
    const preview = vi.spyOn(output, 'preview')
    const pending = studio.preview()
    const rejected = expect(pending).rejects.toThrow()
    studio.dispose()
    finish('<html></html>')
    await rejected
    expect(preview).toHaveBeenCalledOnce()
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
    expect(() => studio.page.create()).toThrow('disposed')
  })
})
