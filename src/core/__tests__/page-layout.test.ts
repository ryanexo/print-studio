import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { registerBuiltinElements } from '@/elements'
import { renderPrintTemplate, renderPrintTemplatePdf } from '@/parser'

import { expandDocument } from '../document-expand'
import {
  createElement,
  createPage,
  createTemplate,
  deserializeDocument,
  NO_TEMPLATE_ID,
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
  it.each(['fixed', 'flow'] as const)(
    'inherits facing margins for %s repeat pagination without changing the source',
    (positionMode) => {
      const inheritedMargins = { bottom: 10, left: 10, right: 10, top: 20 }
      const template = createTemplate('Facing', {
        height: 80,
        margins: inheritedMargins,
        width: 100,
      })
      template.facingPages = true
      template.evenPage = createPage(80, 70)
      const page = createPage()
      page.templateId = template.id
      const member = createElement('rect', {
        height: 20,
        width: 20,
        x: 10,
        y: 20,
      })
      page.elements = [member]
      const document = {
        name: 'Facing document',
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
            positionMode,
          },
        ],
        templates: [template],
        version: '1.0',
      }
      const original = JSON.stringify(document)

      const result = expandDocument(document, {
        items: Array.from({ length: 7 }, () => {
          return {}
        }),
      })

      expect(result.warnings).toEqual([])
      expect(result.document.pages.map((output) => output.height)).toEqual([
        80, 70, 80, 70,
      ])
      expect(
        result.document.pages.map((output) => output.elements.length),
      ).toEqual([2, 2, 2, 1])
      for (const output of result.document.pages) {
        expect(output.margins).toEqual(inheritedMargins)
        const content = getPageContentRect(output)
        for (const node of output.elements) {
          expect(node.y).toBeGreaterThanOrEqual(content.y)
          expect(node.y + node.height).toBeLessThanOrEqual(
            content.y + content.height,
          )
        }
      }
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it.each([undefined, []])(
    'preserves independent legacy page layouts without stored templates: %s',
    (templates) => {
      const page = createPage(100, 150, 'Legacy', { margins })
      const { document } = deserializeDocument({
        pages: [page, createPage(80, 120)],
        templates,
      })
      expect(document.pages[0]).toMatchObject({
        height: 150,
        margins,
        templateId: NO_TEMPLATE_ID,
        width: 100,
      })
      expect(document.pages[1]).toMatchObject({ height: 120, width: 80 })
      const restored = deserializeDocument(
        JSON.parse(JSON.stringify(document)),
      ).document
      expect(resolvePageTemplates(restored).pages).toEqual(document.pages)
      expect(expandDocument(restored, {}).document.pages[0]).toMatchObject({
        height: 150,
        margins,
        width: 100,
      })
    },
  )

  it.each(['fixed', 'flow'] as const)(
    'uses each facing output layout for %s repeat pagination',
    (positionMode) => {
      const template = createTemplate('Facing', {
        height: 100,
        width: 100,
      })
      template.facingPages = true
      template.evenPage = createPage(80, 80, 'Even', {
        margins: { bottom: 40, left: 10, right: 10, top: 10 },
      })
      const page = createPage(210, 297)
      page.templateId = template.id
      const member = createElement('rect', {
        height: 20,
        width: 20,
        x: 10,
        y: 10,
      })
      page.elements = [member]
      const document = {
        name: 'Facing document',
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
            positionMode,
          },
        ],
        templates: [template],
        version: '1.0',
      }
      const original = JSON.stringify(document)
      const result = expandDocument(document, {
        items: Array.from({ length: 8 }, () => {
          return {}
        }),
      })
      expect(
        result.document.pages.map((output) => output.elements.length),
      ).toEqual([4, 1, 3])
      for (const output of result.document.pages) {
        const content = getPageContentRect(output)
        for (const node of output.elements) {
          expect(node.y + node.height).toBeLessThanOrEqual(
            content.y + content.height,
          )
        }
      }
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it('recalculates grid columns and later source page parity after expansion', () => {
    const template = createTemplate('Facing', { height: 60, width: 100 })
    template.facingPages = true
    template.evenPage = createPage(50, 60, 'Even')
    const page = createPage()
    const member = createElement('rect', {
      height: 20,
      width: 20,
      x: 10,
      y: 10,
    })
    page.templateId = template.id
    page.elements = [member]
    const nextPage = createPage()
    nextPage.templateId = template.id
    const document = {
      name: 'Grid',
      pages: [page, nextPage],
      repeatGroups: [
        {
          collection: 'items',
          columns: 4,
          direction: 'grid' as const,
          elementIds: [member.id],
          gapX: 0,
          gapY: 0,
          id: 'grid',
          name: 'Grid',
          pageId: page.id,
        },
      ],
      templates: [template],
      version: '1.0',
    }
    const result = expandDocument(document, {
      items: Array.from({ length: 12 }, () => {
        return {}
      }),
    })
    expect(result.document.pages.map((output) => output.width)).toEqual([
      100, 50, 100,
    ])
    expect(
      result.document.pages.map((output) => output.elements.length),
    ).toEqual([8, 4, 0])
    expect(result.document.pages[2].id).toBe(nextPage.id)
    for (const output of result.document.pages) {
      for (const node of output.elements) {
        expect(node.x + node.width).toBeLessThanOrEqual(output.width)
      }
    }
  })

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
        pages: [
          { ...page, margins: { top: '10' }, templateId: NO_TEMPLATE_ID },
        ],
      }),
    ).toThrow()
  })

  it('round-trips inherited margins without allowing page overrides', () => {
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
    expect(restored.document.pages[0].margins).toEqual(template.page.margins)
    expect(resolvePageTemplates(restored.document).pages[0].margins).toEqual(
      template.page.margins,
    )
    expect(page.margins).not.toBe(margins)
    expect(resolvePageTemplates(document).pages[0].margins).not.toBe(
      page.margins,
    )
  })

  it('inherits layout-only templates and clears stale margins when the template has none', () => {
    const template = createTemplate('Layout', {
      height: 100,
      margins,
      width: 100,
    })
    const page = createPage(210, 297, 'Page', {
      margins: { ...margins, top: 60 },
    })
    page.templateId = template.id
    const document = {
      name: 'Document',
      pages: [page],
      templates: [template],
      version: '1.0',
    }
    const resolved = resolvePageTemplates(document)
    expect(resolved.pages[0]).toMatchObject({
      height: 100,
      margins,
      width: 100,
    })
    expect(resolved.pages[0].margins).not.toBe(template.page.margins)
    expect(resolvePageTemplates(resolved)).toBe(resolved)
    template.page.margins = undefined
    expect(resolvePageTemplates(document).pages[0].margins).toBeUndefined()
    page.templateId = NO_TEMPLATE_ID
    expect(resolvePageTemplates(document).pages[0].margins?.top).toBe(60)
  })

  it('normalizes imported page overrides before validation while preserving template-free pages', () => {
    const template = createTemplate('Layout', {
      height: 100,
      margins,
      width: 100,
    })
    const inheritedPage = {
      ...createPage(),
      margins: { ...margins, left: 1000 },
      templateId: template.id,
      width: 10,
    }
    const independentPage = {
      ...createPage(210, 297, 'Independent', { margins }),
      templateId: NO_TEMPLATE_ID,
    }
    const { document } = deserializeDocument({
      pages: [inheritedPage, independentPage],
      templates: [template],
    })
    expect(document.pages[0]).toMatchObject({
      height: 100,
      margins,
      width: 100,
    })
    expect(document.pages[1]).toMatchObject({
      height: 297,
      margins,
      width: 210,
    })
    expect(document.pages[0].margins).not.toBe(template.page.margins)
  })
})
