// @vitest-environment jsdom
import * as pdfLib from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PluginResources } from '../..'
import type { PrintDocument } from '../../core/types'

import { createDesigner } from '../..'
import {
  createElement,
  createPage,
  deserializeDocument,
} from '../../core/document-model'
import { elementRegistry } from '../../core/element-registry'
import { registerBuiltinElements } from '../../elements'
import { textElement } from '../../elements/definitions/text-element'
import { createAnchor, createPenPatch } from '../../elements/pen/geometry'
import { createPrinter } from '../print-renderer'
import { routePrint } from '../print-target'

registerBuiltinElements()

const instances: ReturnType<typeof createPrinter>[] = []

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose()
  }
})

function fixture(): PrintDocument {
  const page = createPage()
  page.elements.push(
    createElement('text', { props: { text: '{{ order.number }}' } }),
  )
  return { name: 'Order', pages: [page], version: '1.0' }
}

describe('print renderer runtime', () => {
  it('rejects malformed, duplicate and conflicting print targets during registration', () => {
    const print = vi.fn()
    const target = { id: 'external', print }
    expect(() =>
      createPrinter({ printTargets: [null as unknown as typeof target] }),
    ).toThrow('Invalid print target')
    expect(() => createPrinter({ printTargets: [target, target] })).toThrow(
      'Duplicate print target: external',
    )
    expect(() =>
      createPrinter({
        printTargets: [
          { ...target, default: true },
          { ...target, default: true, id: 'second' },
        ],
      }),
    ).toThrow('Conflicting default print target: second')
  })

  it('treats every registered target ID uniformly and falls back only when no target is selected', async () => {
    const template = fixture()
    const browser = vi.fn(async () => {
      return { warnings: [] }
    })
    const print = vi.fn(async () => 'plugin result')
    const targets = [{ id: 'browser', print }]
    const browserOptions = { timeoutMs: 500 }

    await expect(
      routePrint(targets, template, {}, browserOptions, browser),
    ).resolves.toEqual({ warnings: [] })
    expect(browser).toHaveBeenCalledExactlyOnceWith(browserOptions)
    expect(print).not.toHaveBeenCalled()

    const withDefault = [
      ...targets,
      { default: true, id: 'default', print: vi.fn(async () => 'default') },
    ]
    await expect(
      routePrint(withDefault, template, {}, { target: 'browser' }, browser),
    ).resolves.toBe('plugin result')
    expect(withDefault[1].print).not.toHaveBeenCalled()
    expect(browser).toHaveBeenCalledOnce()
  })

  it('does not dispatch an aborted call to the browser or a registered target', async () => {
    const template = fixture()
    const browser = vi.fn()
    const print = vi.fn()
    const reason = new Error('cancelled before dispatch')
    const signal = AbortSignal.abort(reason)
    for (const targets of [[], [{ default: true, id: 'plugin', print }]]) {
      await expect(
        routePrint(targets, template, {}, { signal }, browser),
      ).rejects.toBe(reason)
    }
    expect(browser).not.toHaveBeenCalled()
    expect(print).not.toHaveBeenCalled()
  })

  it('round trips a pen template from the designer and renders it without view plugins', async () => {
    const penDocument: PrintDocument = {
      name: 'Pen',
      pages: [createPage()],
      version: '1.0',
    }
    const studio = createDesigner({ initialDocument: penDocument })
    const printer = createPrinter()
    instances.push(printer)
    try {
      studio.page.active.elements.add({
        ...createPenPatch(
          [createAnchor({ x: 2, y: 3 }), createAnchor({ x: 8, y: 9 })],
          false,
        ),
        type: 'pen-path',
      })
      const { document, skippedTypes } = deserializeDocument(
        JSON.parse(studio.export.json()),
        printer.elements,
      )
      const data = {}
      const html = await printer.toHTML(document, data)
      const studioHtml = await studio.toHTML(data)
      const pdf = await printer.toPDF(document, data)
      expect(skippedTypes).toEqual([])
      expect(html.html.match(/<path[^>]+/g)).toEqual(
        studioHtml.html.match(/<path[^>]+/g),
      )
      expect(html.html).toContain('<path d="M ')
      expect(html.warnings).toEqual([])
      expect(pdf.warnings).toEqual([])
      const bytes = new Uint8Array(await pdf.blob.arrayBuffer())
      const output = await pdfLib.PDFDocument.load(bytes)
      const streams = output.getPage(0).node.Contents()
      if (!(streams instanceof pdfLib.PDFArray)) {
        throw new Error('Missing PDF content streams')
      }
      const stream = streams.lookup(0, pdfLib.PDFRawStream)
      const content = new TextDecoder().decode(
        pdfLib.decodePDFRawStream(stream).decode(),
      )
      expect(content).toMatch(/ c\r?\n/)
    } finally {
      studio.dispose()
    }
  })

  it('uses the same custom resource bundle for initial documents, rendering and parser registration', async () => {
    const resources: PluginResources[] = [
      {
        elements: () => [
          {
            ...textElement,
            toHtml: ({ props }) => `<em>${props.text}</em>`,
            type: 'custom',
          },
        ],
        parsers: () => [
          { id: 'custom', label: 'Custom', parse: async () => 'custom output' },
        ],
      },
    ]
    const initialDocument = fixture()
    initialDocument.pages[0].elements[0].type = 'custom'
    const studio = createDesigner({
      initialDocument,
      resources,
      strictInitialDocument: true,
    })
    const printer = createPrinter({ resources })
    instances.push(printer)
    try {
      const data = { order: { number: 'SO-123' } }
      const html = await printer.toHTML(studio.document.data, data)
      const designerHtml = await studio.toHTML(data)
      expect(html.html).toContain('<em>SO-123</em>')
      expect(designerHtml.html).toContain('<em>SO-123</em>')
      expect(printer.elements.get('pen-path')).toBeDefined()
      expect(
        await printer.parsers.get('custom')?.parse(studio.document.data),
      ).toBe('custom output')
    } finally {
      studio.dispose()
    }
  })

  it('renders actual input without changing the saved template', async () => {
    const studio = createPrinter()
    instances.push(studio)
    const template = fixture()
    const snapshot = JSON.stringify(template)
    const result = await studio.toHTML(template, {
      order: { number: 'SO-123' },
    })
    expect(result.html).toContain('SO-123')
    expect(result.warnings).toEqual([])
    expect(JSON.stringify(template)).toBe(snapshot)
  })

  it('isolates custom element rendering and bindings between instances', async () => {
    const text = elementRegistry.get('text')
    if (!text) {
      throw new Error('Text element missing')
    }
    const first = createPrinter({
      elements: [
        {
          ...text,
          resolveBindings() {
            return { props: { text: 'first' } }
          },
          toHtml: ({ props }) => String(props.text),
          type: 'host',
        },
      ],
    })
    const second = createPrinter({
      elements: [
        {
          ...text,
          toHtml: () => 'second',
          type: 'host',
        },
      ],
    })
    instances.push(first, second)
    const template = fixture()
    template.pages[0].elements[0].type = 'host'
    const results = await Promise.all([
      first.toHTML(template, {}),
      second.toHTML(template, {}),
    ])
    expect(results[0].html).toContain('first')
    expect(results[1].html).toContain('second')
    expect(elementRegistry.get('host')).toBeUndefined()
  })

  it('reports failures through the configured error runtime and rejects', async () => {
    const failure = new Error('renderer failed')
    const capture = vi
      .fn()
      .mockResolvedValue({ duplicate: false, handled: true })
    const studio = createPrinter({
      errors: { addRule: () => () => {}, capture, subscribe: () => () => {} },
      parsers: [
        {
          id: 'html',
          label: 'host',
          parse: async () => {
            throw failure
          },
        },
      ],
    })
    instances.push(studio)
    await expect(studio.toHTML(fixture(), {})).rejects.toBe(failure)
    expect(capture).toHaveBeenCalledWith(failure, { source: 'runtime.html' })
    studio.dispose()
    studio.dispose()
    await expect(studio.toHTML(fixture(), {})).rejects.toThrow('disposed')
  })

  it('passes the configured image timeout to parser options', async () => {
    const parse = vi.fn(async (_document, options) => {
      expect(options.imageLoadTimeoutMs).toBe(100)
      return '<p>ok</p>'
    })
    const studio = createPrinter({
      parsers: [{ id: 'html', label: 'Configured', parse }],
      rendering: { imageLoadTimeoutMs: 100 },
    })
    instances.push(studio)
    await studio.toHTML(fixture(), {})
    expect(parse).toHaveBeenCalledOnce()
  })
})
