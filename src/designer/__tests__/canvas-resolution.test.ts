// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createEditorRuntime } from '../context/editor-runtime'

let ctx: ReturnType<typeof createEditorRuntime>

function required<Value>(value: null | undefined | Value): Value {
  if (value === undefined || value === null) {
    throw new Error('Missing canvas fixture')
  }
  return value
}

beforeEach(() => {
  ctx = createEditorRuntime()
  ctx.store().document.create()
})

afterEach(() => {
  ctx.dispose?.()
  vi.restoreAllMocks()
})

describe('canvas resolution', () => {
  it('does not remeasure unchanged elements during a transient move', () => {
    const store = ctx.store()
    const text = required(store.element.add('text'))
    const table = required(store.element.add('table'))
    const definition = required(ctx.elements.get(table.type))
    const measure = vi.spyOn(definition, 'measureSize')
    const pageId = store.page.activeId
    const previous = required(store.canvas.getPage(pageId)).elements[1]
    expect(measure).toHaveBeenCalled()
    measure.mockClear()

    store.element.updateMany([{ id: text.id, patch: { x: text.x + 10 } }], {
      transient: true,
    })

    const displayed = required(store.canvas.getPage(pageId)).elements
    expect(displayed[0].x).toBe(text.x)
    expect(displayed[1]).toBe(previous)
    expect(measure).not.toHaveBeenCalled()

    store.element.updateProps(table.id, { fontSize: 18 }, { transient: true })
    expect(required(store.canvas.getPage(pageId)).elements[1]).not.toBe(
      previous,
    )
    expect(measure).toHaveBeenCalled()
  })

  it('refreshes cached bindings when preview data changes and after undo', () => {
    const store = ctx.store()
    const text = required(store.element.add('text'))
    store.element.updateProps(text.id, { text: '{{ data.value }}' })
    store.dataSource.upsert({
      key: 'data',
      label: 'Data',
      sampleData: { value: 'First' },
      schema: [],
      type: 'object',
    })
    const pageId = store.page.activeId
    const readText = () =>
      required(store.canvas.getPage(pageId)).elements[0].props.text
    store.view.updateSettings({ previewWithData: true })
    expect(readText()).toBe('First')

    store.dataSource.upsert({
      key: 'data',
      label: 'Data',
      sampleData: { value: 'Second' },
      schema: [],
      type: 'object',
    })
    expect(readText()).toBe('Second')
    store.history.undo()
    expect(readText()).toBe('First')
    store.history.redo()
    expect(readText()).toBe('Second')
    store.view.updateSettings({ previewWithData: false })
    expect(readText()).toBe('{{ data.value }}')
  })

  it('invalidates previews when a plugin replaces an element definition', () => {
    const store = ctx.store()
    const node = required(store.element.add('text'))
    const pageId = store.page.activeId
    const original = required(ctx.elements.get(node.type))
    expect(required(store.canvas.getPage(pageId)).elements[0].props.text).toBe(
      node.props.text,
    )

    ctx.elements.unregister(node.type)
    ctx.elements.register({
      ...original,
      resolvePreviewProps: ({ props }) => {
        return { ...props, text: 'Plugin preview' }
      },
    })
    expect(required(store.canvas.getPage(pageId)).elements[0].props.text).toBe(
      'Plugin preview',
    )
    expect(node.props.text).not.toBe('Plugin preview')
  })

  it('refreshes document variables when page order or document metadata changes', () => {
    const store = ctx.store()
    store.page.add(210, 297)
    const text = required(store.element.add('text'))
    store.element.updateProps(text.id, {
      text: '{{ $document.documentName }} / {{ $document.pageNumber }} / {{ $document.pageCount }}',
    })
    store.view.updateSettings({ previewWithData: true })
    const pageId = store.page.activeId
    const readText = () =>
      required(store.canvas.getPage(pageId)).elements[0].props.text
    store.document.rename('Report')
    expect(readText()).toBe('Report / 2 / 2')
    store.page.remove(store.page.list[0].id)
    expect(readText()).toBe('Report / 1 / 1')
    store.history.undo()
    expect(readText()).toBe('Report / 2 / 2')
  })
})
