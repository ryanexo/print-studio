import { afterEach, describe, expect, it, vi } from 'vitest'

import { createElement, createPage } from '@/core/document-model'
import { ElementRegistry } from '@/core/element-registry'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import { rectElement } from '@/elements/definitions/rect-element'

import { HtmlParser } from '../html/html-parser'
import { PdfParser } from '../pdf/pdf-parser'

registerBuiltinElements()

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parser error propagation', () => {
  it('isolates rotated output when a canvas context is unavailable', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const drawElement = vi.fn()
    const elements = new ElementRegistry()
    elements.register({ ...rectElement, toPdf: drawElement })
    const page = createPage()
    const node = createElement('rect', {}, elements)
    node.rotation = 45
    page.elements.push(node)

    const warnings: string[] = []
    await expect(
      new PdfParser(elements).parse(
        { name: 'Failure', pages: [page], version: '1.0' },
        { onWarning: (message) => warnings.push(message) },
      ),
    ).resolves.toBeInstanceOf(Blob)
    expect(warnings).toHaveLength(1)
    expect(drawElement).not.toHaveBeenCalled()
  })

  it.each(['html', 'pdf', 'rotatedPdf'] as const)(
    'isolates %s output when an element renderer fails',
    async (format) => {
      const failure = new Error('Renderer failed')
      const elements = new ElementRegistry()
      elements.register({
        ...rectElement,
        toHtml({ node }) {
          if (node.name === 'healthy') {
            return 'healthy output'
          }
          throw failure
        },
        toPdf({ node }) {
          if (node.name === 'healthy') {
            return
          }
          throw failure
        },
      })
      const page = createPage()
      const node = createElement('rect', {}, elements)
      node.rotation = format === 'rotatedPdf' ? 45 : 0
      page.elements.push(node)
      const parser =
        format === 'html' ? new HtmlParser(elements) : new PdfParser(elements)
      page.elements.push(createElement('rect', { name: 'healthy' }, elements))
      const warnings: string[] = []
      const output = await parser.parse(
        { name: 'Failure', pages: [page], version: '1.0' },
        { onWarning: (message) => warnings.push(message) },
      )
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(node.name)
      if (format === 'html') {
        expect(output).toContain('healthy output')
      } else {
        expect(output).toBeInstanceOf(Blob)
      }
    },
  )
})
