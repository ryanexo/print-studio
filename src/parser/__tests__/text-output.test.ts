import { jsPDF } from 'jspdf'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PrintDocument } from '@/core/types'

import { createElement, createPage } from '@/core/document-model'
import { PdfDraw } from '@/core/render/pdf-draw'
import { registerBuiltinElements } from '@/elements'
import { textElement } from '@/elements/definitions/text-element'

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
            measureText: (text: string) => {
              return { width: text.length * 6 }
            },
            scale: vi.fn(),
          }
        },
      }
    },
  })
  vi.spyOn(
    jsPDF.API as unknown as Record<string, (...args: unknown[]) => unknown>,
    'addImage',
  ).mockReturnThis()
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
        content: { format: 'plain', value: '{{ quantity }}' },
        fontFamily,
      },
    }),
  ]
  return { name: 'Bound text', pages: [page], version: '1.0' }
}

describe('bound text output', () => {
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
      expect(
        (
          template.pages[0].elements[0].props.content as
            undefined | { value: string }
        )?.value,
      ).toBe('{{ quantity }}')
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
})
