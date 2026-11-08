// @vitest-environment jsdom
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import type { DesignStudio } from '@/index'

import { getStudioContext } from '@/designer/facade/bindings'
import { createErrorRuntime, createPrintStudio } from '@/index'

const studios: DesignStudio[] = []

function createStudio(options: Parameters<typeof createPrintStudio>[0] = {}) {
  const studio = createPrintStudio(options)
  studios.push(studio)
  return studio
}

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.dispose()
  }
  vi.restoreAllMocks()
})

describe('public print studio facade', () => {
  it('exposes design operations without the editor context or UI plugins', () => {
    const studio = createStudio()
    expectTypeOf<DesignStudio>().not.toHaveProperty('context')
    expectTypeOf<DesignStudio>().not.toHaveProperty('execute')
    expect(studio).not.toHaveProperty('context')
    expect(studio).not.toHaveProperty('execute')
    expect(studio).not.toHaveProperty('elements')
    expect(studio.events).not.toHaveProperty('emit')
    const context = getStudioContext(studio)
    expect(context.plugins.list()).toEqual([
      'builtin:events',
      'builtin:domain-commands',
      'builtin:follow-layout',
    ])
    expect(context.commands.get('file.print')).toBeUndefined()
    expect(context.elements.get('text')?.previewComponent).toBeUndefined()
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
    expect(getStudioContext(studio).store().ui.toasts).toEqual([])
  })

  it('cancels browser output when disposed during rendering', async () => {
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
    const output = getStudioContext(studio).output
    if (!output) {
      throw new Error('Missing browser output')
    }
    const preview = vi.spyOn(output, 'preview')
    const pending = studio.preview()
    const rejected = expect(pending).rejects.toThrow()
    studio.dispose()
    finish('<html></html>')
    await rejected
    expect(preview).not.toHaveBeenCalled()
    expect(() => studio.page.create()).toThrow('disposed')
  })
})
