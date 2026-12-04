// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { createElement, createPage } from '../../core/document-model'
import { ElementRegistry } from '../../core/element-registry'
import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { HtmlParser } from '../v1.0.0/html-parser'
import { PdfParser } from '../v1.0.0/pdf-parser'

registerBuiltinElements()

describe('parser error propagation', () => {
  it.each(['html', 'pdf', 'rotatedPdf'] as const)(
    'isolates %s output when an element renderer fails',
    async (format) => {
      const failure = new Error('Renderer failed')
      const elements = new ElementRegistry()
      const toHtml = vi.fn(() => {
        throw failure
      })
      const toPdf = vi.fn(() => {
        throw failure
      })
      elements.register({
        ...rectElement,
        toHtml,
        toPdf,
        type: 'custom-failure',
      })
      const drawHealthy = vi.fn()
      elements.register({
        ...rectElement,
        toHtml: () => 'healthy output',
        toPdf: drawHealthy,
      })
      const page = createPage()
      const node = createElement('custom-failure', {}, elements)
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
        expect(toPdf).not.toHaveBeenCalled()
      } else {
        expect(output).toBeInstanceOf(Blob)
        expect(toHtml).not.toHaveBeenCalled()
        expect(toPdf).toHaveBeenCalledOnce()
        expect(drawHealthy).toHaveBeenCalledOnce()
      }
    },
  )
})
