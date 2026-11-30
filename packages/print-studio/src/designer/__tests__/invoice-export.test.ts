import { describe, expect, it, vi } from 'vitest'

import type { PdfElementContext } from '../../core/element-registry'
import type { TableProps } from '../../elements/table/table-style'

import { buildSampleInput } from '../../core/data-source'
import { expandDocument } from '../../core/document-expand'
import { deserializeDocument } from '../../core/document-model'
import { registerBuiltinElements } from '../../elements'
import { tableElement } from '../../elements/definitions/table-element'
import { buildTableLayout } from '../../elements/table/table-layout'
import { renderTableHtml } from '../../elements/table/table-render'
import { normalizeTableProps } from '../../elements/table/table-style'
import invoiceDocument from '../template-library/builtin/invoice.json'

registerBuiltinElements()

describe('invoice export', () => {
  it.each([1, 3])(
    'exports %i copies of invoice rows at the configured width in HTML and PDF',
    (copies) => {
      const document = deserializeDocument(invoiceDocument).document
      const original = JSON.stringify(document)
      const data = structuredClone(buildSampleInput(document))
      const invoice = data.invoice as { items: unknown[] }
      invoice.items = Array.from({ length: copies }, () => invoice.items).flat()
      const result = expandDocument(document, data)
      const detailPages = result.document.pages.slice(1)
      expect(detailPages.length).toBeGreaterThan(0)
      expect(result.warnings).toEqual([])
      const printedRows: string[][] = []
      for (const page of detailPages) {
        const node = page.elements.find((element) => element.type === 'table')
        if (!node) {
          throw new Error('Missing invoice continuation table')
        }
        const props = normalizeTableProps(node.props) as unknown as TableProps
        const grid = buildTableLayout(props, {
          elementHeightMm: node.height,
          elementWidthMm: node.width,
        })
        expect(grid.widthMm).toBeCloseTo(190)
        expect(grid.colWidthsMm).toHaveLength(8)
        expect(Math.min(...grid.colWidthsMm)).toBeGreaterThan(10)
        const html = renderTableHtml(props, {
          elementHeightMm: node.height,
          elementWidthMm: node.width,
        })
        expect(html.match(/<table\b[^>]*>/)?.[0]).toContain('width: 100%')
        const rect = vi.fn()
        tableElement.toPdf({
          draw: { line: vi.fn(), rect, text: vi.fn() },
          node,
          props,
        } as unknown as PdfElementContext)
        expect(rect.mock.calls[0][2]).toBeCloseTo(190)
        printedRows.push(...props.rows.filter((row) => row.some(Boolean)))
      }
      expect(printedRows).toHaveLength(invoice.items.length)
      expect(detailPages.length).toBeGreaterThanOrEqual(copies)
      expect(JSON.stringify(document)).toBe(original)
    },
  )
})
