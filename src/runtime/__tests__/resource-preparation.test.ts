import { jsPDF } from 'jspdf'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '@/core/types'

import { createElement, createPage } from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import { createEditorRuntime } from '@/designer/context/editor-runtime'
import { useDocumentActions } from '@/designer/services/document-actions'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import {
  parseToHtml,
  parseToPdfBlob,
  renderPrintTemplate,
  renderPrintTemplatePdf,
} from '@/parser'

import { createPrinter } from '../print-renderer'

registerBuiltinElements()

const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  document.head
    .querySelectorAll('style[data-resource-test]')
    .forEach((style) => style.remove())
  Reflect.deleteProperty(document, 'fonts')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fixture(): PrintDocument {
  const page = createPage()
  page.elements = [
    createElement('text', {
      props: {
        autoHeight: true,
        content: { format: 'plain', value: '{{ message }}' },
        fontFamily: '{{ family }}',
      },
    }),
  ]
  return { name: 'Resources', pages: [page], version: '1.0' }
}

function installFonts(load = vi.fn().mockResolvedValue([])) {
  const faces = new Set<FontFace>()
  const fonts = {
    add: vi.fn((face: FontFace) => faces.add(face)),
    delete: vi.fn((face: FontFace) => faces.delete(face)),
    forEach: (callback: (face: FontFace) => void) => faces.forEach(callback),
    load,
  }
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  return fonts
}

function rendererWithMeasurement(
  measure = vi.fn(() => {
    return { height: 42 }
  }),
) {
  const text = elementRegistry.get('text')
  if (!text) {
    throw new Error('Missing text definition')
  }
  const renderer = createPrinter({
    elements: [{ ...text, measureSize: measure }],
  })
  disposers.push(renderer.dispose)
  return { measure, renderer }
}

describe('output resource preparation', () => {
  it('fills omitted text properties before font collection in every output entry', async () => {
    vi.spyOn(
      jsPDF.API as unknown as Record<string, (...args: unknown[]) => unknown>,
      'addImage',
    ).mockReturnThis()
    const fonts = installFonts()
    const renderer = createPrinter()
    disposers.push(renderer.dispose)
    const template = fixture()
    template.pages[0].elements[0].props = {
      autoHeight: false,
      content: { format: 'plain', value: 'Default font' },
      fontFamily: undefined,
    }
    const original = structuredClone(template)
    const html = await renderer.toHTML(template, {})
    expect(html.warnings).toEqual([])
    expect(html.html).toContain('Default font')
    expect(html.html).not.toContain('undefined')
    expect(await renderPrintTemplate(template, {})).toMatchObject({
      html: html.html,
      warnings: [],
    })
    expect(await parseToHtml(template)).toBe(html.html)
    const pdf = await renderer.toPDF(template, {})
    expect(pdf.warnings).toEqual([])
    expect(pdf.blob.size).toBeGreaterThan(0)
    expect(await renderPrintTemplatePdf(template, {})).toMatchObject({
      warnings: [],
    })
    expect(await parseToPdfBlob(template)).toBeInstanceOf(Blob)
    expect(fonts.load).toHaveBeenCalledTimes(6)
    for (const [font, text] of fonts.load.mock.calls) {
      expect(font).toBe('normal 400 16px "Microsoft YaHei"')
      expect(text).toBe(Array.from(new Set('Default font')).join(''))
    }
    expect(template).toEqual(original)
  })

  it('uses the instance definition to normalize custom and inherited template properties before resources', async () => {
    const fonts = installFonts()
    const text = elementRegistry.get('text')
    if (!text) {
      throw new Error('Missing text definition')
    }
    const renderer = createPrinter({
      elements: [
        {
          ...text,
          createProps() {
            return { ...text.createProps(), fontFamily: 'Instance font' }
          },
          type: 'customText',
        },
      ],
    })
    disposers.push(renderer.dispose)
    const template = fixture()
    const header = createPage()
    const node = template.pages[0].elements[0]
    node.type = 'customText'
    node.props = {
      autoHeight: false,
      content: { format: 'plain', value: 'Header' },
    }
    header.elements = [node]
    template.pages[0].elements = []
    template.pages[0].templateId = 'header'
    template.templates = [{ id: 'header', name: 'Header', page: header }]
    const original = structuredClone(template)
    const result = await renderer.toHTML(template, {})
    expect(result.html).toContain('Header')
    expect(result.warnings).toEqual([])
    expect(fonts.load).toHaveBeenCalledWith(
      'normal 400 16px "Instance font"',
      'Headr',
    )
    expect(template).toEqual(original)
  })

  it('loads the bound font and actual characters before measuring or paginating', async () => {
    let release: (faces: FontFace[]) => void = () => {}
    const ready = new Promise<FontFace[]>((resolve) => {
      release = resolve
    })
    const fonts = installFonts(vi.fn(() => ready))
    const { measure, renderer } = rendererWithMeasurement()
    const template = fixture()
    const original = JSON.stringify(template)
    const pending = renderer.toHTML(template, {
      family: 'Receipt',
      message: '订单 AB',
    })
    expect(fonts.load).toHaveBeenCalledWith(
      'normal 400 16px "Receipt"',
      '订单 AB',
    )
    expect(measure).not.toHaveBeenCalled()
    release([])
    const result = await pending
    expect(measure).toHaveBeenCalledOnce()
    expect(result.html).toContain('height: 42mm')
    expect(JSON.stringify(template)).toBe(original)
  })

  it('prepares fonts for each bound repeat item and excludes unused templates', async () => {
    const fonts = installFonts()
    const { renderer } = rendererWithMeasurement()
    const template = fixture()
    const page = template.pages[0]
    template.repeatGroups = [
      {
        collection: 'items',
        columns: 1,
        direction: 'vertical',
        elementIds: [page.elements[0].id],
        gapX: 0,
        gapY: 0,
        id: 'repeat',
        name: 'Repeat',
        pageId: page.id,
      },
    ]
    const unused = createPage()
    unused.elements = [
      createElement('text', {
        props: {
          content: { format: 'plain', value: 'unused' },
          fontFamily: 'Unused',
        },
      }),
    ]
    template.templates = [{ id: 'unused', name: 'Unused', page: unused }]
    await renderer.toHTML(template, {
      items: [
        { family: 'First', message: '甲' },
        { family: 'Second', message: '乙' },
      ],
    })
    expect(fonts.load).toHaveBeenCalledWith('normal 400 16px "First"', '甲')
    expect(fonts.load).toHaveBeenCalledWith('normal 400 16px "Second"', '乙')
    expect(fonts.load).toHaveBeenCalledTimes(2)
  })

  it('collects table header and body fonts from resolved rows and cell styles', async () => {
    const fonts = installFonts()
    const renderer = createPrinter()
    disposers.push(renderer.dispose)
    const template = fixture()
    template.pages[0].elements = [
      createElement('table', {
        bindings: { rows: 'items' },
        props: {
          columns: [
            {
              align: 'left',
              bind: 'name',
              bold: true,
              title: '名称',
              width: 1,
            },
          ],
          fontFamily: 'Body',
          headerFontFamily: 'Header',
        },
      }),
    ]
    await renderer.toHTML(template, { items: [{ name: '商品' }] })
    expect(fonts.load).toHaveBeenCalledWith('normal 700 16px "Header"', '名称')
    expect(fonts.load).toHaveBeenCalledWith('normal 700 16px "Body"', '商品')
  })

  it('embeds only used font faces, resolves relative URLs and preserves font source fallbacks', async () => {
    const face = {
      family: 'Receipt',
      style: 'normal',
      unicodeRange: 'U+0-10FFFF',
      weight: '400',
    } as FontFace
    installFonts(vi.fn().mockResolvedValue([face]))
    const style = document.createElement('style')
    style.dataset.resourceTest = ''
    style.textContent =
      '@font-face { font-family: Receipt; src: url(/missing.woff2), url(/receipt.woff2); font-weight: 400; } @font-face { font-family: Receipt; src: url(/unused-bold.woff2); font-weight: 700; }'
    document.head.append(style)
    const fetchResource = vi.fn(async (url: string) => {
      if (url.endsWith('/missing.woff2')) {
        return new Response('', { status: 404 })
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'font/woff2' },
      })
    })
    vi.stubGlobal('fetch', fetchResource)
    const { renderer } = rendererWithMeasurement()
    const result = await renderer.toHTML(fixture(), {
      family: 'Receipt',
      message: 'AB',
    })
    expect(result.html).toContain('data:font/woff2;base64,AQID')
    expect(result.html).not.toContain('/unused-bold.woff2')
    expect(fetchResource.mock.calls.map(([url]) => url)).toEqual([
      new URL('/missing.woff2', document.baseURI).href,
      new URL('/receipt.woff2', document.baseURI).href,
    ])
  })

  it('rejects font failures through the instance error runtime before measuring', async () => {
    installFonts(vi.fn().mockRejectedValue(new Error('Font request failed')))
    const { measure, renderer } = rendererWithMeasurement()
    const capture = vi.spyOn(renderer.errors, 'capture')
    await expect(
      renderer.toHTML(fixture(), { family: 'Receipt', message: 'AB' }),
    ).rejects.toMatchObject({
      code: 'render.font-load-failed',
    })
    expect(capture).toHaveBeenCalledOnce()
    expect(measure).not.toHaveBeenCalled()
  })

  it('loads configured fonts without host CSS and releases the temporary font faces', async () => {
    class TestFontFace {
      family: string
      status = 'loaded'
      style = 'normal'
      unicodeRange = 'U+0-10FFFF'
      weight = '400'

      constructor(family: string) {
        this.family = family
      }
    }
    vi.stubGlobal('FontFace', TestFontFace)
    const fonts = installFonts()
    fonts.load.mockImplementation(async () => {
      return fonts.add.mock.calls.map(([face]) => face)
    })
    const renderer = createPrinter({
      rendering: {
        fonts: [{ family: 'Receipt', url: 'data:font/ttf;base64,AQID' }],
      },
    })
    disposers.push(renderer.dispose)
    const template = fixture()
    template.pages[0].elements[0].props.autoHeight = false
    const result = await renderer.toHTML(template, {
      family: 'Receipt',
      message: 'AB',
    })
    expect(result.html).toContain('data:font/ttf;base64,AQID')
    expect(fonts.add).toHaveBeenCalledOnce()
    expect(fonts.delete).toHaveBeenCalledWith(fonts.add.mock.calls[0][0])
  })

  it.each(['timeout', 'abort', 'dispose'] as const)(
    'stops before layout on font %s',
    async (action) => {
      vi.useFakeTimers()
      installFonts(vi.fn(() => new Promise<FontFace[]>(() => {})))
      const { measure, renderer } = rendererWithMeasurement()
      const controller = new AbortController()
      const pending = renderer.toHTML(
        fixture(),
        { family: 'Receipt', message: 'AB' },
        undefined,
        {
          signal: controller.signal,
          timeoutMs: 50,
        },
      )
      let expected: { code?: string; name?: string } = { name: 'AbortError' }
      if (action === 'timeout') {
        expected = { code: 'render.resource-timeout' }
      } else if (action === 'dispose') {
        expected = { code: 'render.cancelled' }
      }
      const rejected = expect(pending).rejects.toMatchObject(expected)
      if (action === 'timeout') {
        await vi.advanceTimersByTimeAsync(50)
      } else if (action === 'dispose') {
        renderer.dispose()
      } else {
        controller.abort()
      }
      await rejected
      expect(measure).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it('uses the same preparation for web commands, previews and PDF export', async () => {
    const fonts = installFonts()
    const text = elementRegistry.get('text')
    if (!text) {
      throw new Error('Missing text definition')
    }
    const measure = vi.fn(() => {
      return { height: 42 }
    })
    const context = createEditorRuntime({
      elements: [{ ...text, measureSize: measure }],
      initialDocument: fixture(),
      parsers: [
        {
          id: 'pdf',
          label: 'Test PDF',
          parse: vi.fn(async () => new Blob(['PDF'])),
        },
      ],
      storage: false,
    })
    measure.mockClear()
    measure.mockImplementation(() => {
      expect(fonts.load).toHaveBeenCalled()
      return { height: 42 }
    })
    disposers.push(() => context.dispose?.())
    const input = { family: 'Receipt', message: 'AB' }
    const actions = useDocumentActions(context)
    const preview = await actions.renderPreviewHtml(input)
    expect(preview.html).toContain('height: 42mm')
    await context.commands.execute('output.pdf', input)
    expect(fonts.load).toHaveBeenCalledTimes(2)
    expect(measure).toHaveBeenCalledTimes(2)
  })

  it('prepares fonts in standalone parser helpers too', async () => {
    const fonts = installFonts()
    const template = fixture()
    template.pages[0].elements[0].props.autoHeight = false
    await renderPrintTemplate(template, { family: 'Receipt', message: 'AB' })
    template.pages[0].elements[0].props.fontFamily = 'Raw'
    await parseToHtml(template)
    expect(fonts.load).toHaveBeenCalledWith('normal 400 16px "Receipt"', 'AB')
    expect(fonts.load).toHaveBeenCalledWith(
      'normal 400 16px "Raw"',
      expect.any(String),
    )
  })

  it('keeps the web document and input stable while remote fonts are loading', async () => {
    let release: (faces: FontFace[]) => void = () => {}
    const load = vi.fn(
      () =>
        new Promise<FontFace[]>((resolve) => {
          release = resolve
        }),
    )
    installFonts(load)
    const template = fixture()
    template.pages[0].elements[0].props.autoHeight = false
    const context = createEditorRuntime({
      initialDocument: template,
      storage: false,
    })
    disposers.push(() => context.dispose?.())
    const input = { family: 'Receipt', message: 'Original' }
    const store = context.store()
    const pending = store.rendering.html(store.document.data, input)
    input.message = 'Changed input'
    store.element.updateProps(store.document.data.pages[0].elements[0].id, {
      content: { format: 'plain', value: 'Changed template' },
    })
    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    release([])
    const result = await pending
    expect(result.html).toContain('Original')
    expect(result.html).not.toContain('Changed input')
    expect(result.html).not.toContain('Changed template')
    expect(
      (
        store.document.data.pages[0].elements[0].props.content as
          undefined | { value: string }
      )?.value,
    ).toBe('Changed template')
  })
})
