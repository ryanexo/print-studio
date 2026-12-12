import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '../../core/types'
import type { PagedPreview } from '../preview-document'
import type { HtmlParseOptions } from '../v1.0.0/html-parser'

import { createElement, createPage } from '../../core/document-model'
import { documentVariableRegistry } from '../../core/document-variables'
import { elementRegistry } from '../../core/element-registry'
import { registerBuiltinElements } from '../../elements'
import { createBuiltinParserRegistry } from '../registry'
import { createRenderRuntime } from '../render-runtime'

registerBuiltinElements()
const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
})

function documentWith(...types: string[]): PrintDocument {
  const page = createPage()
  page.elements = types.map((type) => createElement(type))
  return { name: 'Main thread test', pages: [page], version: '1.0' }
}

function setup() {
  const runtime = createRenderRuntime({
    elements: elementRegistry,
    parsers: createBuiltinParserRegistry(elementRegistry).registry,
  })
  disposers.push(runtime.dispose)
  return runtime
}

describe('main-thread rendering', () => {
  it('renders bound HTML without mutating the source document', async () => {
    const runtime = setup()
    const document = documentWith('text', 'rect')
    document.pages[0].elements[0].props = {
      autoHeight: false,
      text: '{{ message }}',
    }
    Reflect.deleteProperty(document.pages[0].elements[1], 'props')
    const original = structuredClone(document)
    const result = await runtime.html(document, { message: 'Main thread' })
    expect(result.html).toContain('Main thread')
    expect(result.warnings).toEqual([])
    expect(document).toEqual(original)
  })

  it('omits hidden group members from bound and unbound HTML without mutating the document', async () => {
    const runtime = setup()
    const document = documentWith('text', 'text')
    const page = document.pages[0]
    const [hidden, visible] = page.elements
    hidden.props.text = 'hidden-group-label'
    visible.props.text = 'visible-layer-label'
    document.elementGroups = [
      {
        elementIds: [hidden.id],
        id: 'hidden-group',
        name: 'Hidden',
        pageId: page.id,
        visible: false,
      },
    ]
    for (const data of [undefined, {}]) {
      const { html } = await runtime.html(document, data)
      expect(html).not.toContain('hidden-group-label')
      expect(html).toContain('visible-layer-label')
    }
    expect(hidden.visible).toBe(true)
  })

  it('renders selected preview pages and serializes the full document for printing', async () => {
    const runtime = setup()
    const document = documentWith()
    document.pages = Array.from({ length: 10 }, (_, index) => {
      const paper = createPage(index === 9 ? 80 : 210, 140)
      paper.elements.push(
        createElement('text', { props: { text: `label-${index}` } }),
      )
      return paper
    })
    const preview = await runtime.preview(document, {})
    expect(preview.paged?.pages.at(-1)).toEqual({ height: 140, width: 80 })
    const page = await preview.paged?.renderPage(9)
    expect(page).toContain('label-9')
    expect(page).not.toContain('label-0')
    expect(preview.paged?.frameHtml(page ?? '')).not.toContain(
      '@page printPage9',
    )
    const full = await preview.paged?.toHTML()
    const exported = await runtime.html(document, {})
    expect(full).toBe(exported.html)
    expect(full?.match(/<section data-print-page/g)).toHaveLength(10)
    const pendingPrint = preview.paged?.toHTML()
    preview.paged?.dispose()
    await expect(pendingPrint).rejects.toMatchObject({ name: 'AbortError' })
    await expect(preview.paged?.renderPage(0)).rejects.toThrow()
  })

  it.each([150, 900])(
    'keeps table output identical after incremental measurement (height=%s mm)',
    async (height) => {
      const runtime = setup()
      const page = createPage(210, height)
      page.elements.push(
        createElement('table', {
          bindings: { rows: 'items' },
          height: height - 20,
          props: {
            columns: [{ bind: 'label', title: 'Label', width: 1 }],
            pagination: { crossPage: true },
          },
          y: 10,
        }),
      )
      const document: PrintDocument = {
        name: 'Bound table',
        pages: [page, ...Array.from({ length: 8 }, () => createPage())],
        version: '1.0',
      }
      const input = {
        items: Array.from({ length: 80 }, (_, index) => {
          return { label: `Row ${index + 1}` }
        }),
      }
      const preview = await runtime.preview(document, input)
      const exported = await runtime.html(document, input)
      expect(await preview.paged?.toHTML()).toBe(exported.html)
    },
  )

  it('preserves a custom preview session prototype and disposes it once', async () => {
    const dispose = vi.fn()
    const onWarning = vi.fn()
    class CustomPreview implements PagedPreview {
      pages = [{ height: 200, width: 100 }]
      constructor(private warn?: (message: string) => void) {}
      dispose() {
        dispose()
      }
      frameHtml(body: string) {
        return body
      }
      async renderPage(index: number) {
        this.warn?.('Deferred warning')
        return String(this.pages[index].width)
      }
      async toHTML() {
        return this.renderPage(0)
      }
    }
    const { registry: parsers } = createBuiltinParserRegistry(elementRegistry)
    parsers.unregister('html')
    const controller = new AbortController()
    let abortOnPrepare = false
    parsers.register({
      id: 'html',
      label: 'Custom preview',
      parse: async () => 'Complete document',
      preparePreview(_document, options) {
        if (abortOnPrepare) {
          controller.abort()
        }
        return new CustomPreview((options as HtmlParseOptions).onWarning)
      },
    })
    const runtime = createRenderRuntime({ parsers })
    disposers.push(runtime.dispose)
    const document = documentWith()
    document.pages = Array.from({ length: 9 }, () => createPage())
    const preview = await runtime.preview(document, undefined, { onWarning })
    expect(onWarning).not.toHaveBeenCalled()
    await expect(preview.paged?.renderPage(0)).resolves.toBe('100')
    expect(preview.warnings).toEqual(['Deferred warning'])
    expect(onWarning).toHaveBeenCalledWith('Deferred warning')
    preview.paged?.dispose()
    preview.paged?.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)

    abortOnPrepare = true
    await expect(
      runtime.preview(document, undefined, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(dispose).toHaveBeenCalledTimes(2)
  })

  it('prepares PDF on the main thread', async () => {
    const runtime = setup()
    const result = await runtime.pdf(documentWith('rect'), {})
    expect(result.blob.type).toBe('application/pdf')
    const content = await result.blob.text()
    expect(content).toMatch(/^%PDF-/)
  })

  it('resolves registered document variables', async () => {
    disposers.push(
      documentVariableRegistry.register({
        label: () => 'Business',
        name: 'business',
        resolve: () => 'Custom value',
        type: 'string',
      }),
    )
    const runtime = setup()
    const document = documentWith('text')
    document.pages[0].elements[0].props.text = '{{ $document.business }}'
    const result = await runtime.html(document, {})
    expect(result.html).toContain('Custom value')
  })

  it('uses a replacement parser for the initial parser version', async () => {
    const { registry: parsers } = createBuiltinParserRegistry(elementRegistry)
    parsers.unregister('html')
    parsers.register({
      id: 'html',
      label: 'Custom',
      parse: async () => 'Custom HTML',
    })
    const runtime = createRenderRuntime({ parsers })
    disposers.push(runtime.dispose)
    await expect(runtime.html(documentWith('rect'), {})).resolves.toMatchObject(
      { html: 'Custom HTML' },
    )
  })

  it('cancels pending work when disposed', async () => {
    const runtime = setup()
    const pending = runtime.html(documentWith('rect'), {})
    runtime.dispose()
    await expect(pending).rejects.toMatchObject({ code: 'render.cancelled' })
  })
})
