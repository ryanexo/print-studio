import * as pdfLib from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'

import { HtmlParser } from '../../parser/v1.0.0/html-parser'
import { PdfParser } from '../../parser/v1.0.0/pdf-parser'
import {
  createPage,
  deserializeDocument,
  NO_TEMPLATE_ID,
} from '../document-model'
import { resolvePageBackground, resolvePdfColor } from '../render/color'
import { PdfDraw } from '../render/pdf-draw'

describe('page background rendering', () => {
  it('resolves CSS colors for PDF drawing primitives', () => {
    expect(resolvePdfColor('rgba(255, 0, 0, 0.4)')).toBe('#ff9999')
    expect(resolvePdfColor('rgba(255, 0, 0, 1)')).toBe('#ff0000')
  })
  it.each([
    ['rgba(255, 5, 5, 0.31)', '#ffb2b2'],
    ['rgb(255, 5, 5)', '#ff0505'],
    ['rgb(100% 0% 0% / 50%)', '#ff8080'],
    ['rgba(255, 5, 5, 0)', '#ffffff'],
    ['rgba(255, 5, 5, 1)', '#ff0505'],
    ['#ff000080', '#ff7f7f'],
    ['#f008', '#ff7777'],
    ['#123', '#112233'],
    ['#123456', '#123456'],
    ['transparent', '#ffffff'],
    ['none', '#ffffff'],
    ['', '#ffffff'],
    [undefined, '#ffffff'],
  ])('composites %s onto white paper as %s', (value, expected) => {
    expect(resolvePageBackground(value)).toBe(expected)
  })

  it('uses the same opaque background in HTML and PDF without changing document data', async () => {
    const page = createPage(30, 40, 'Color', {
      background: 'rgba(255, 5, 5, 0.31)',
    })
    page.templateId = NO_TEMPLATE_ID
    const { document } = deserializeDocument({ pages: [page] })
    const original = JSON.stringify(document)
    const rect = vi.spyOn(PdfDraw.prototype, 'rect')
    try {
      const html = await new HtmlParser().parse(document)
      expect(html).toContain('background:#ffb2b2')
      expect(html).not.toContain('rgba(255, 5, 5, 0.31)')

      const pdf = await new PdfParser().parse(document)
      expect(pdf.size).toBeGreaterThan(0)
      expect(rect).toHaveBeenCalledWith(0, 0, 30, 40, { fill: '#ffb2b2' })
      expect(JSON.stringify(document)).toBe(original)
    } finally {
      rect.mockRestore()
    }
  })

  it('does not leak fill colors between pages with different alpha values', async () => {
    const { document } = deserializeDocument({
      pages: [
        createPage(30, 40, 'First', { background: '#0000ff' }),
        createPage(30, 40, 'Second', { background: 'rgba(255, 5, 5, 0.31)' }),
      ],
    })
    const fills: string[] = []
    const original = pdfLib.PDFPage.prototype.drawRectangle
    const rect = vi
      .spyOn(pdfLib.PDFPage.prototype, 'drawRectangle')
      .mockImplementation(function (this: pdfLib.PDFPage, options = {}) {
        original.call(this, options)
        if (options.color?.type === 'RGB') {
          fills.push(
            [options.color.red, options.color.green, options.color.blue]
              .map((channel) =>
                Math.round(channel * 255)
                  .toString(16)
                  .padStart(2, '0'),
              )
              .join(''),
          )
        }
      })
    try {
      await new PdfParser().parse(document)
      expect(fills).toEqual(['0000ff', 'ffb2b2'])
    } finally {
      rect.mockRestore()
    }
  })
})
