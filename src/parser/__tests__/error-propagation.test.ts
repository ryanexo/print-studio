// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createElement, createPage } from '@/core/document-model'
import { ElementRegistry } from '@/core/element-registry'
import { rectElement } from '@/elements/definitions/rect-element'

import { HtmlParser } from '../html/html-parser'
import { PdfParser } from '../pdf/pdf-parser'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parser error propagation', () => {
  it('rejects rotated output when a canvas context is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const drawElement = vi.fn()
    const elements = new ElementRegistry()
    elements.register({ ...rectElement, toPdf: drawElement })
    const page = createPage()
    const node = createElement('rect', {}, elements)
    node.rotation = 45
    page.elements.push(node)

    await expect(
      new PdfParser(elements).parse({
        name: 'Failure',
        pages: [page],
        version: '1.0',
      }),
    ).rejects.toMatchObject({
      cause: { code: 'render.pdf-rotated-element-failed' },
      name: 'DesignerException',
    })
    expect(drawElement).not.toHaveBeenCalled()
  })

  it.each(['html', 'pdf', 'rotatedPdf'] as const)(
    'rejects %s output when an element renderer fails',
    async (format) => {
      const failure = new Error('Renderer failed')
      const elements = new ElementRegistry()
      elements.register({
        ...rectElement,
        toHtml() {
          throw failure
        },
        toPdf() {
          throw failure
        },
      })
      const page = createPage()
      const node = createElement('rect', {}, elements)
      node.rotation = format === 'rotatedPdf' ? 45 : 0
      page.elements.push(node)
      const parser =
        format === 'html' ? new HtmlParser(elements) : new PdfParser(elements)
      await expect(
        parser.parse({ name: 'Failure', pages: [page], version: '1.0' }),
      ).rejects.toMatchObject({
        cause:
          format === 'rotatedPdf'
            ? expect.objectContaining({ cause: failure })
            : failure,
        name: 'DesignerException',
      })
    },
  )
})
