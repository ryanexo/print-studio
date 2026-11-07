import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { registerBuiltinElements } from '@/elements'
import { renderPrintTemplate, renderPrintTemplatePdf } from '@/parser'

import {
  createElement,
  createPage,
  createTemplate,
  deserializeDocument,
  resolvePageTemplates,
} from '../document-model'
import { elementRegistry } from '../element-registry'
import { getPageContentRect, resolvePageMargins } from '../page-layout'

const margins = { bottom: 15, left: 10, right: 20, top: 25 }

beforeEach(() => {
  registerBuiltinElements()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('page content area', () => {
  it('keeps HTML and PDF on the same expanded coordinates without printing margin guides', async () => {
    const page = createPage(100, 100, 'Page', {
      margins: { bottom: 10, left: 10, right: 10, top: 10 },
    })
    const member = createElement('rect', {
      height: 30,
      width: 30,
      x: 10,
      y: 30,
    })
    page.elements = [member]
    const document = {
      name: 'Document',
      pages: [page],
      repeatGroups: [
        {
          collection: 'items',
          columns: 1,
          direction: 'vertical' as const,
          elementIds: [member.id],
          gapX: 0,
          gapY: 0,
          id: 'group',
          name: 'Group',
          pageId: page.id,
          positionMode: 'flow' as const,
        },
      ],
      version: '1.0',
    }
    const input = { items: [{}, {}, {}, {}] }
    const definition = elementRegistry.get('rect')
    if (!definition) {
      throw new Error('Missing rectangle definition')
    }
    const draw = vi.spyOn(definition, 'toPdf')
    const htmlResult = await renderPrintTemplate(document, input)
    const pdfResult = await renderPrintTemplatePdf(document, input)
    expect(htmlResult.html.match(/<section class="print-page"/g)).toHaveLength(
      2,
    )
    expect(htmlResult.html).toContain('@page { size: 100mm 100mm; margin: 0; }')
    expect(htmlResult.html).toMatch(/top:\s*30mm/)
    expect(htmlResult.html).toMatch(/top:\s*10mm/)
    expect(htmlResult.html).not.toContain('page-view__margins')
    expect(
      draw.mock.calls.map(([context]) => [context.node.x, context.node.y]),
    ).toEqual([
      [10, 30],
      [10, 60],
      [10, 10],
      [10, 40],
    ])
    expect(pdfResult.blob.size).toBeGreaterThan(0)
    expect(
      draw.mock.calls.every(([context]) => context.page.margins?.top === 10),
    ).toBe(true)
    expect(member.y).toBe(30)
  })

  it('keeps old pages unchanged and resolves asymmetric margins in millimeters', () => {
    expect(getPageContentRect(createPage())).toEqual({
      height: 297,
      width: 210,
      x: 0,
      y: 0,
    })
    expect(
      getPageContentRect(createPage(210, 297, 'Page', { margins })),
    ).toEqual({
      height: 257,
      width: 180,
      x: 10,
      y: 25,
    })
  })

  it.each([-1, NaN, Infinity])('rejects invalid margin %s', (top) => {
    expect(() => resolvePageMargins({ ...margins, top })).toThrow()
  })

  it('rejects empty content areas and invalid imported margins', () => {
    expect(() => createPage(30, 40, 'Page', { margins })).toThrow()
    const page = createPage()
    expect(() =>
      deserializeDocument({
        name: 'Invalid',
        pages: [{ ...page, margins: { top: '10' } }],
      }),
    ).toThrow()
  })

  it('round-trips margins without inheriting them from page templates', () => {
    const page = createPage(210, 297, 'Page', { margins })
    const template = createTemplate()
    template.background = '#eeeeee'
    template.page.margins = { ...margins, top: 50 }
    page.templateId = template.id
    const document = {
      name: 'Document',
      pages: [page],
      templates: [template],
      version: '1.0',
    }
    const restored = deserializeDocument(JSON.parse(JSON.stringify(document)))
    expect(restored.document.pages[0].margins).toEqual(margins)
    expect(resolvePageTemplates(restored.document).pages[0].margins).toEqual(
      margins,
    )
    expect(page.margins).not.toBe(margins)
    expect(resolvePageTemplates(document).pages[0].margins).not.toBe(
      page.margins,
    )
  })
})
