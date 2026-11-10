import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '@/elements'
import { rectElement } from '@/elements/definitions/rect-element'
import { HtmlParser } from '@/parser/html/html-parser'

import type { PrintDocument } from '../types'

import { expandDocument } from '../document-expand'
import {
  createElement,
  createPage,
  createTemplate,
  deserializeDocument,
} from '../document-model'
import { ElementRegistry, elementRegistry } from '../element-registry'
import { getContextInspectorSections } from '../inspector'
import { resolvePageExtensionNode } from '../page-extensions'

beforeEach(() => registerBuiltinElements())

function fixture(scope: 'all' | 'remaining' = 'all') {
  const page = createPage(140, 240)
  const layout = createTemplate('清单', {
    height: 297,
    margins: { bottom: 20, left: 15, right: 15, top: 20 },
    width: 210,
  })
  const target = createElement('table', {
    height: 230,
    props: {
      pagination: { repeatHeader: true, rowsPerPage: 12 },
      summary: {
        columns: { 1: { type: 'sum' } },
        enabled: true,
        scope: 'lastPage',
      },
    },
    width: 180,
    x: 15,
    y: 25,
  })
  layout.page.elements.push(
    createElement('text', {
      props: {
        text: '单号 {{ number }} · {{ $document.pageNumber }}/{{ $document.pageCount }}',
      },
    }),
    target,
  )
  const table = createElement('table', {
    bindings: { rows: 'items' },
    props: {
      columns: [
        { bind: 'name', title: '名称', width: 2 },
        { bind: 'amount', title: '金额', width: 1 },
      ],
      overflow: {
        elementId: target.id,
        enabled: true,
        message: '以明细为准',
        scope,
        templateId: layout.id,
        threshold: 8,
      },
      summary: {
        columns: { 1: { type: 'sum' } },
        enabled: true,
        scope: 'lastPage',
      },
    },
    width: 120,
    y: 35,
  })
  page.elements.push(table)
  const document: PrintDocument = {
    name: '发票',
    pages: [page],
    templates: [layout],
    version: '1.0',
  }
  return { document, layout, page, table, target }
}
function input(count: number) {
  return {
    items: Array.from({ length: count }, (_, index) => {
      return { amount: index + 1, name: '商品' + (index + 1) }
    }),
    number: 'INV-1',
  }
}
function rows(document: PrintDocument, index: number): string[][] {
  return document.pages[index].elements.find((node) =>
    Array.isArray(node.props.rows),
  )?.props.rows as string[][]
}

describe('overflow detail layouts', () => {
  it('inherits live styles and ignores hacked target bindings, fields and pagination before evaluation', () => {
    const { document, layout, table, target } = fixture()
    layout.owner = { elementId: table.id, purpose: 'overflow' }
    layout.requiredElements = [{ elementId: target.id, type: target.type }]
    table.props.color = '#123456'
    target.bindings = { rows: 'missing.hacked' }
    target.props.color = '{{ missing.color }}'
    target.props.columns = [
      { bind: 'hacked', title: '{{ missing.title }}', width: 3 },
    ]
    target.props.pagination = {
      crossPage: false,
      fixedRows: true,
      rowsPerPage: 1,
    }
    const original = JSON.stringify(document)
    const result = expandDocument(document, input(9))
    expect(rows(result.document, 1)).toHaveLength(9)
    expect(rows(result.document, 1)[0]).toEqual(['商品1', '1'])
    expect(result.document.pages[1].elements[1].props.color).toBe('#123456')
    expect(result.warnings.join()).not.toContain('missing')
    const canvas = resolvePageExtensionNode(document, target, elementRegistry)
    expect(canvas.props.color).toBe('#123456')
    table.props.color = '#654321'
    expect(
      resolvePageExtensionNode(document, target, elementRegistry).props.color,
    ).toBe('#654321')
    table.props.color = '#123456'
    expect(JSON.stringify(document)).toBe(original)
    const sections = elementRegistry.get('table')?.inspectorSections ?? []
    const fields = getContextInspectorSections(
      sections,
      document,
      target,
      elementRegistry,
    ).flatMap((section) => section.fields)
    expect(fields.map((field) => field.key)).toEqual([
      'columns',
      'pagination.fillEmptyRows',
    ])
    expect(fields[0].binding).toBeUndefined()
    expect(
      getContextInspectorSections(sections, document, table, elementRegistry),
    ).toBe(sections)
  })

  it.each([0, 8])('does not generate a detail page for %i rows', (count) => {
    const { document } = fixture()
    const result = expandDocument(document, input(count))
    expect(result.document.pages).toHaveLength(1)
    expect(rows(result.document, 0)).toHaveLength(count)
  })
  it('replaces the home details and lists all rows on A4 without mutating the template', () => {
    const { document } = fixture()
    const original = JSON.stringify(document)
    const result = expandDocument(document, input(9))
    expect(
      result.document.pages.map((page) => [page.width, page.height]),
    ).toEqual([
      [140, 240],
      [210, 297],
    ])
    expect(rows(result.document, 0)).toEqual([['以明细为准', '']])
    expect(rows(result.document, 1)).toHaveLength(9)
    expect(rows(result.document, 1)[0][0]).toBe('商品1')
    expect(result.document.pages[1].elements[0].props.text).toBe(
      '单号 INV-1 · 2/2',
    )
    const table = result.document.pages[1].elements[1]
    expect([table.x, table.y, table.width]).toEqual([15, 25, 180])
    expect(JSON.stringify(document)).toBe(original)
  })
  it('keeps the first eight rows and sends only the remaining data to the detail layout', () => {
    const { document } = fixture('remaining')
    const result = expandDocument(document, input(10))
    expect(rows(result.document, 0)).toHaveLength(9)
    expect(rows(result.document, 0)[7][0]).toBe('商品8')
    expect(rows(result.document, 1)).toEqual([
      ['商品9', '9'],
      ['商品10', '10'],
    ])
    expect(result.document.pages[1].elements[1].props.rowOffset).toBe(8)
    expect(
      (
        result.document.pages[0].elements[0].props.summary as {
          values: string[]
        }
      ).values[1],
    ).toBe('55')
  })
  it('uses the detail rows-per-page setting and repeats headers on every detail page', () => {
    const { document } = fixture()
    const result = expandDocument(document, input(30))
    expect(result.document.pages).toHaveLength(4)
    expect(
      result.document.pages
        .slice(1)
        .map((_, index) => rows(result.document, index + 1).length),
    ).toEqual([12, 12, 6])
    expect(
      result.document.pages
        .slice(1)
        .every((page) => page.width === 210 && page.height === 297),
    ).toBe(true)
    expect(result.document.pages[3].elements[1].props.headerVisible).toBe(true)
    expect(
      (
        result.document.pages[3].elements[1].props.summary as {
          values: string[]
        }
      ).values[1],
    ).toBe('465')
  })
  it('limits overflow detail pages to the target design height', () => {
    const { document, target } = fixture()
    target.height = 35
    const original = JSON.stringify(document)
    const result = expandDocument(document, input(30))
    const tables = result.document.pages.slice(1).map((page) => {
      return page.elements[1]
    })
    expect(tables.length).toBeGreaterThan(3)
    expect(tables.flatMap((table) => table.props.rows)).toHaveLength(30)
    for (const table of tables) {
      expect(table.height).toBeLessThanOrEqual(target.height)
    }
    expect(JSON.stringify(document)).toBe(original)
  })
  it('keeps overflow home output on the original page when follow blocks exist', () => {
    const { document, page, table } = fixture()
    const signature = createElement('text', {
      props: { text: '签字' },
      x: 10,
      y: 120,
    })
    page.elements.push(signature)
    document.followBlocks = [
      {
        elementIds: [signature.id],
        gap: 5,
        id: 'follow',
        name: '签字',
        pageId: page.id,
        target: { id: table.id, kind: 'element' },
      },
    ]
    const result = expandDocument(document, input(9))
    expect(result.document.pages).toHaveLength(2)
    expect(
      result.document.pages[0].elements.some(
        (node) => node.props.text === '签字',
      ),
    ).toBe(true)
    expect(rows(result.document, 1)).toHaveLength(9)
  })
  it.each(['missing', 'hidden', 'type'] as const)(
    'isolates a %s detail target and preserves the original rows',
    (failure) => {
      const { document, layout, page, target } = fixture()
      const healthy = createElement('text', { props: { text: '正常内容' } })
      page.elements.push(healthy)
      if (failure === 'missing') {
        layout.page.elements = []
      } else if (failure === 'hidden') {
        target.visible = false
      } else {
        target.type = 'text'
      }
      const result = expandDocument(document, input(9))
      expect(result.warnings.join()).toContain('明细表格')
      expect(rows(result.document, 0)).toHaveLength(9)
      expect(
        result.document.pages[0].elements.find((node) => node.id === healthy.id)
          ?.props.text,
      ).toBe('正常内容')
      document.templates = []
      const missing = expandDocument(document, input(9))
      expect(missing.warnings.join()).toContain('页面模板')
      expect(rows(missing.document, 0)).toHaveLength(9)
    },
  )
  it('preserves the overflow settings through JSON roundtrip', () => {
    const { document, table } = fixture('remaining')
    const restored = deserializeDocument(
      JSON.parse(JSON.stringify(document)),
    ).document
    expect(restored.pages[0].elements[0].props.overflow).toEqual(
      table.props.overflow,
    )
  })
  it('retains a merge crossing the home boundary and source cell styles', () => {
    const { document, table } = fixture('remaining')
    table.props.merges = [{ col: 0, colspan: 1, row: 7, rowspan: 3 }]
    table.props.cellOverrides = { '8:1': { color: '#ff0000' } }
    const result = expandDocument(document, input(10))
    const target = result.document.pages[1].elements[1]
    expect((target.props.rows as string[][])[0][0]).toBe('商品8')
    expect(target.props.merges).toEqual([
      { col: 0, colspan: 1, row: 0, rowspan: 2 },
    ])
    expect(target.props.cellOverrides).toEqual({ '8:1': { color: '#ff0000' } })
  })
  it('reports insufficient home space and keeps the original document unchanged', () => {
    const { document, table } = fixture()
    table.y = 235
    const original = JSON.stringify(document)
    const result = expandDocument(document, input(8))
    expect(
      result.warnings.some((warning) => warning.includes('预留空间')),
    ).toBe(true)
    expect(JSON.stringify(document)).toBe(original)
  })
  it('declares each output paper size in HTML', async () => {
    const { document } = fixture()
    const expanded = expandDocument(document, input(9)).document
    const html = await new HtmlParser().parse(expanded)
    expect(html).toContain('@page printPage0 { size: 140mm 240mm;')
    expect(html).toContain('@page printPage1 { size: 210mm 297mm;')
    expect(html).toContain('page:printPage1;')
  })
})

it.each(['resolveBindings', 'measureSize', 'paginate', 'overflow'] as const)(
  'isolates failures in the %s element capability',
  (capability) => {
    const registry = new ElementRegistry()
    registry.register({ ...rectElement })
    const page = createPage()
    page.elements.push(createElement('rect', {}, registry))
    const definition = registry.get('rect')
    if (!definition) {
      throw new Error('Missing fixture definition')
    }
    Object.assign(definition, {
      ...rectElement,
      [capability]: () => {
        throw new Error('bad capability')
      },
    })
    registry.register({ ...rectElement, type: 'healthy' })
    const healthy = createElement('healthy', {}, registry)
    page.elements.push(healthy)
    const result = expandDocument(
      { name: 'isolated', pages: [page], version: '1' },
      {},
      registry,
    )
    expect(result.warnings.join()).toContain('bad capability')
    expect(
      result.document.pages[0].elements.find((node) => node.id === healthy.id)
        ?.visible,
    ).toBe(true)
  },
)
