import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '../../core/types'

import { createElement, createPage } from '../../core/document-model'
import { PdfDraw } from '../../core/render/pdf-draw'
import { ptToPx, PX_PER_MM } from '../../core/units'
import { registerBuiltinElements } from '../../elements'
import { textElement } from '../../elements/definitions/text-element'
import { renderPrintTemplate, renderPrintTemplatePdf } from '../index'

registerBuiltinElements()

const fillText = vi.fn()

beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => {
      return {
        getContext: () => {
          return {
            fillText,
            letterSpacing: '0px',
            measureText: (text: string) => {
              return { width: text.length * 6 }
            },
            scale: vi.fn(),
          }
        },
      }
    },
  })
  vi.spyOn(PdfDraw.prototype, 'image').mockResolvedValue(undefined)
})

afterEach(() => {
  fillText.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function createTemplate(fontFamily: string): PrintDocument {
  const page = createPage()
  page.elements = [
    createElement('text', {
      props: {
        ...textElement.createProps(),
        fontFamily,
        text: '{{ quantity }}',
      },
    }),
  ]
  return { name: 'Bound text', pages: [page], version: '1.0' }
}

describe('bound text output', () => {
  it.each([15, -5, 0])(
    'centers spaced text in HTML and raster PDF (%s pt)',
    async (letterSpacing) => {
      const template = createTemplate('Microsoft YaHei')
      const node = template.pages[0].elements[0]
      Object.assign(node.props, {
        letterSpacing,
        text: '收款收据',
        textAlign: 'center',
      })
      const { html } = await renderPrintTemplate(template, {})
      await renderPrintTemplatePdf(template, {})

      if (letterSpacing) {
        expect(html).toContain(
          `left: calc(${ptToPx(letterSpacing)}px / 2); position: relative`,
        )
      } else {
        expect(html).not.toContain('left: calc(0px / 2)')
      }
      expect(fillText).toHaveBeenCalledWith(
        '收款收据',
        expect.closeTo(
          (node.width * PX_PER_MM) / 2 + ptToPx(letterSpacing) / 2,
        ),
        expect.any(Number),
      )
    },
  )

  it.each([
    ['Microsoft YaHei', 1, '1'],
    ['Microsoft YaHei', 0, '0'],
    ['Microsoft YaHei', false, 'false'],
    ['Microsoft YaHei', true, 'true'],
    ['Arial', 1, '1'],
    ['Arial', 0, '0'],
    ['Arial', false, 'false'],
    ['Arial', true, 'true'],
  ])(
    'renders %s bound value %s in PDF and HTML',
    async (fontFamily, value, expected) => {
      const template = createTemplate(fontFamily)
      const input = { quantity: value }
      const drawText = vi.spyOn(PdfDraw.prototype, 'text')
      const { blob } = await renderPrintTemplatePdf(template, input)
      const { html } = await renderPrintTemplate(template, input)

      expect(blob.type).toBe('application/pdf')
      expect(html).toContain(`>${expected}</div>`)
      expect(drawText).toHaveBeenCalledWith(
        expect.objectContaining({ text: expected }),
      )
      if (fontFamily === 'Arial') {
        expect(blob.size).toBeGreaterThan(0)
      } else {
        expect(fillText.mock.calls.map((call) => call[0])).toContain(expected)
      }
      expect(template.pages[0].elements[0].props.text).toBe('{{ quantity }}')
    },
  )

  it('exports numeric quantities from repeated delivery items', async () => {
    const template = createTemplate('Microsoft YaHei')
    const page = template.pages[0]
    template.repeatGroups = [
      {
        collection: 'bill.items',
        columns: 1,
        direction: 'vertical',
        elementIds: [page.elements[0].id],
        gapX: 2,
        gapY: 2,
        id: 'details',
        name: 'Delivery items',
        pageId: page.id,
        positionMode: 'fixed',
      },
    ]
    const { blob, warnings } = await renderPrintTemplatePdf(template, {
      bill: { items: [{ quantity: 1 }, { quantity: 0 }, { quantity: 20 }] },
    })

    expect(blob.type).toBe('application/pdf')
    expect(warnings).toEqual([])
    expect(fillText.mock.calls.map((call) => call[0])).toEqual(['1', '0', '20'])
  })

  it('renders tabbed Latin text without a standard-font encoding error', async () => {
    const template = createTemplate('Arial')
    template.pages[0].elements[0].props.text = 'A\tB'
    const { blob, warnings } = await renderPrintTemplatePdf(template, {})
    expect(blob.size).toBeGreaterThan(0)
    expect(warnings).toEqual([])
    expect(fillText.mock.calls.map((call) => call[0])).toContain('A\tB')
  })
})
