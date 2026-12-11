import { PDFPage } from 'pdf-lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TextWrapMode } from '../../core/render/text-wrap'
import type { PrintDocument } from '../../core/types'

import { createElement, createPage } from '../../core/document-model'
import { PdfDraw } from '../../core/render/pdf-draw'
import { wrapTextLines } from '../../core/render/text-layout'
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

describe('text wrapping', () => {
  const identifier = 'B123456789123456789'

  it.each<{ expected: string[]; mode?: TextWrapMode; style: string }>([
    {
      expected: ['ID:', 'B123456789', '123456789'],
      style: 'overflow-wrap: anywhere',
    },
    {
      expected: ['ID:', identifier],
      mode: 'normal',
      style: 'overflow-wrap: normal',
    },
    {
      expected: ['ID: B12345', '6789123456', '789'],
      mode: 'character',
      style: 'line-break: anywhere',
    },
  ])(
    'renders $mode wrapping for a bound identifier in HTML and PDF',
    async ({ expected, mode, style }) => {
      const template = createTemplate('Microsoft YaHei')
      const node = template.pages[0].elements[0]
      node.width = 60 / PX_PER_MM
      node.height = 30
      Object.assign(node.props, { text: 'ID: {{ quantity }}', wrapMode: mode })
      const input = { quantity: identifier }
      const { html } = await renderPrintTemplate(template, input)
      const { warnings } = await renderPrintTemplatePdf(template, input)

      expect(warnings).toEqual([])
      expect(html).toContain(style)
      expect(html).toContain(`ID: ${identifier}`)
      expect(fillText.mock.calls.map((call) => call[0])).toEqual(expected)
    },
  )

  it('wraps an identifier on its own line, but keeps shorter words whole', () => {
    expect(wrapTextLines(identifier, '', 60)).toEqual([
      'B123456789',
      '123456789',
    ])
    expect(wrapTextLines('AB CDE', '', 24)).toEqual(['AB', 'CDE'])
    expect(wrapTextLines('AB CDE', '', 24, 0, 'character')).toEqual([
      'AB C',
      'DE',
    ])
  })

  it('clips native PDF text to its element rectangle and restores graphics state', async () => {
    const template = createTemplate('Arial')
    const node = template.pages[0].elements[0]
    node.width = 12
    node.height = 4
    Object.assign(node.props, { text: identifier, wrapMode: 'normal' })
    const pushOperators = vi.spyOn(PDFPage.prototype, 'pushOperators')

    const { warnings } = await renderPrintTemplatePdf(template, {})

    expect(warnings).toEqual([])
    expect(fillText).not.toHaveBeenCalled()
    const calls = pushOperators.mock.calls.map((batch) =>
      batch.map(String).map((operator) => operator.split(' ').at(-1)),
    )
    const clip = calls.findIndex((batch) => batch.includes('W'))
    expect(clip).toBeGreaterThanOrEqual(0)
    expect(calls[clip]).toEqual(['q', 're', 'W', 'n'])
    expect(calls[clip + 1]).toEqual(['q', 'Tc'])
    expect(calls.slice(clip + 2, clip + 4)).toEqual([['Q'], ['Q']])
  })

  it.each(['overflow', 'normal', 'character'] as const)(
    'preserves mandatory breaks and excludes hanging spaces from %s lines',
    (mode) => {
      expect(
        wrapTextLines('A  \r\nB\u2028\u2028C\u2029D ', '', 60, 0, mode),
      ).toEqual(['A', 'B', '', 'C', 'D'])
    },
  )

  it('preserves explicit line breaks and avoids splitting grapheme clusters', () => {
    expect(wrapTextLines('甲乙丙丁\r\n\r\n戊己', '', 12, 0, 'normal')).toEqual([
      '甲乙',
      '丙丁',
      '',
      '戊己',
    ])
    expect(wrapTextLines('\u0600猫\u0600犬', '', 12, 0, 'normal')).toEqual([
      '\u0600猫',
      '\u0600犬',
    ])
    expect(wrapTextLines('e\u0301e\u0301', '', 12)).toEqual([
      'e\u0301',
      'e\u0301',
    ])
    expect(wrapTextLines('👩‍💻👩‍💻', '', 30, 0, 'character')).toEqual(['👩‍💻', '👩‍💻'])
  })
})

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
