// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import {
  composePrintHtml,
  PrintHtmlPageLimitError,
  PrintHtmlPageSelectionError,
} from '../renderer/services/print-html-layout'

/** 创建带矢量内容和物理尺寸的模板页面。 */
function documentWithPages(sizes: string[]): Document {
  const pages = sizes
    .map(
      (size, index) =>
        `<section data-print-page style="width:${size};height:150mm"><svg><text>page-${index + 1}</text></svg></section>`,
    )
    .join('')
  return new DOMParser().parseFromString(
    `<html><head></head><body>${pages}</body></html>`,
    'text/html',
  )
}

describe('HTML print layout', () => {
  it('selects and scales pages while retaining vector HTML', () => {
    const result = composePrintHtml(
      documentWithPages(['100mm', '100mm', '100mm']),
      {
        orientation: 'landscape',
        pageRanges: [{ from: 2, to: 3 }],
        paperName: 'A4',
        scaling: { mode: 'fit' },
      },
      10,
    )
    const output = new DOMParser().parseFromString(result.content, 'text/html')
    const sheets = output.querySelectorAll('[data-print-sheet]')
    expect(result.pages).toBe(2)
    expect(result.sheet.width).toBeGreaterThan(result.sheet.height)
    expect(sheets).toHaveLength(2)
    expect(sheets[0]?.textContent).toContain('page-2')
    expect(sheets[1]?.textContent).toContain('page-3')
    expect(output.querySelectorAll('svg')).toHaveLength(2)
    expect(output.querySelector('canvas')).toBeNull()
    expect(
      sheets[0]?.querySelector<HTMLElement>('[data-print-page]')?.style
        .transform,
    ).toMatch(/^scale\(/u)
  })

  it('rejects invalid selections and unsupported mixed paper sizes', () => {
    expect(() =>
      composePrintHtml(
        documentWithPages(['100mm']),
        { pageRanges: [{ from: 2, to: 2 }] },
        10,
      ),
    ).toThrow(PrintHtmlPageSelectionError)
    expect(() =>
      composePrintHtml(documentWithPages(['100mm', '120mm']), {}, 10),
    ).toThrow('common paper size')
  })

  it('reports actual and allowed pages before applying the page range', () => {
    expect(() =>
      composePrintHtml(
        documentWithPages(['100mm', '100mm']),
        { pageRanges: [{ from: 1, to: 1 }] },
        1,
      ),
    ).toThrow(
      expect.objectContaining({
        constructor: PrintHtmlPageLimitError,
        maxPages: 1,
        pages: 2,
      }),
    )
  })
})
