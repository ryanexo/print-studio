import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TableProps } from '../../elements/table/table-style'
import type { PdfElementContext } from '../element-registry'
import type { PrintDocument } from '../types'

import { registerBuiltinElements } from '../../elements'
import { rectElement } from '../../elements/definitions/rect-element'
import { tableElement } from '../../elements/definitions/table-element'
import { resolveTableCellStyle } from '../../elements/table/table-cell-style'
import { buildTableLayout } from '../../elements/table/table-layout'
import { renderTableHtml } from '../../elements/table/table-render'
import { normalizeTableProps } from '../../elements/table/table-style'
import { HtmlParser } from '../../parser/v1.0.0/html-parser'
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
      pagination: { fixedRows: true, repeatHeader: true, rowsPerPage: 12 },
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
      heightMode: 'fixed',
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
  it('preserves the original merged media value and appearance across the overflow cutoff', () => {
    const { document, table } = fixture('remaining')
    const columns = table.props.columns as TableProps['columns']
    columns[0].display = {
      color: '#123456',
      heightMm: 12,
      level: 'H',
      type: 'qrcode',
    }
    table.props.merges = [{ col: 0, colspan: 1, row: 7, rowspan: 3 }]
    const expanded = expandDocument(document, input(10)).document
    const home = expanded.pages[0].elements[0]
    const detail = expanded.pages[1].elements.find(
      (node) => node.type === 'table',
    )
    if (!detail) {
      throw new Error('Missing detail table')
    }
    const grid = buildTableLayout(detail.props as unknown as TableProps, {
      elementHeightMm: detail.height,
      elementWidthMm: detail.width,
    })
    expect(
      grid.rows.find((row) => row.kind === 'body')?.cells[0],
    ).toMatchObject({
      media: { display: columns[0].display, value: '商品8' },
      rowSpan: 2,
    })
    expect(
      renderTableHtml(home.props as unknown as TableProps, {
        elementHeightMm: home.height,
        elementWidthMm: home.width,
      }),
    ).toContain('以明细为准')
  })

  it('resolves inherited backgrounds when materializing detail pages', () => {
    const { document, layout } = fixture()
    const base = createTemplate('Base layout')
    base.background = '#123456'
    layout.baseTemplateId = base.id
    layout.page.background = '#abcdef'
    document.templates = [layout, base]

    const expanded = expandDocument(document, input(20)).document
    expect(expanded.pages.length).toBeGreaterThan(1)
    for (const page of expanded.pages.slice(1)) {
      expect(page.background).toBe('#123456')
    }
  })

  it.each([
    ['fixed', true],
    ['fixed', false],
    ['percent', true],
    ['percent', false],
  ] as const)(
    'keeps implicit continuation weights independent of source %s widths (managed: %s)',
    (widthMode, managed) => {
      const { document, layout, table, target } = fixture()
      if (managed) {
        layout.owner = { elementId: table.id, purpose: 'overflow' }
      }
      layout.requiredElements = [{ elementId: target.id, type: target.type }]
      target.bindings = { rows: 'items' }
      table.props.columns = [
        { bind: 'name', title: '名称', width: 60, widthMode },
        { bind: 'amount', title: '金额', width: 40, widthMode },
      ]
      target.props.columns = [
        { title: '旧名称', width: 3 },
        { title: '旧金额', width: 1 },
      ]
      const original = JSON.stringify(document)
      if (managed) {
        const canvas = resolvePageExtensionNode(
          document,
          target,
          elementRegistry,
        )
        expect(canvas.props.columns).toMatchObject([
          { title: '名称', width: 3, widthMode: 'weight' },
          { title: '金额', width: 1, widthMode: 'weight' },
        ])
      }

      for (const source of [
        document,
        deserializeDocument(JSON.parse(JSON.stringify(document))).document,
      ]) {
        const result = expandDocument(source, input(40))
        expect(result.warnings).toEqual([])
        expect(result.document.pages.length).toBeGreaterThan(2)
        expect(
          result.document.pages.slice(1).flatMap((page) => {
            return page.elements[1].props.rows
          }),
        ).toHaveLength(40)
        for (const page of result.document.pages.slice(1)) {
          const node = page.elements[1]
          const props = normalizeTableProps(node.props) as unknown as TableProps
          const grid = buildTableLayout(props, {
            elementHeightMm: node.height,
            elementWidthMm: node.width,
          })
          expect(grid.colWidthsMm).toEqual([135, 45])
          expect(grid.widthMm).toBe(180)
        }
      }
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it.each(['all', 'remaining'] as const)(
    'applies independent message alignment in %s scope through HTML and PDF',
    async (scope) => {
      const { document, table } = fixture(scope)
      table.height = 120
      const settings = table.props.overflow as TableProps['overflow']
      table.props.cellOverrides = {
        '0:0': { color: '#123456', vAlign: 'middle' },
      }
      const baseline = expandDocument(document, input(10)).document.pages[0]
        .elements[0]
      for (const [align, vAlign] of [
        ['left', 'top'],
        ['center', 'middle'],
        ['right', 'bottom'],
      ] as const) {
        table.props.overflow = {
          ...settings,
          messageAlign: align,
          messageVAlign: vAlign,
        }
        const original = JSON.stringify(document)
        const restored = deserializeDocument(JSON.parse(original)).document
        expect(restored.pages[0].elements[0].props.overflow).toMatchObject({
          messageAlign: align,
          messageVAlign: vAlign,
        })
        const result = expandDocument(restored, input(10))
        const home = result.document.pages[0].elements[0]
        const props = normalizeTableProps(home.props) as unknown as TableProps
        const layout = buildTableLayout(props, {
          elementHeightMm: home.height,
          elementWidthMm: home.width,
        })
        const message = layout.rows
          .flatMap((row) => row.cells)
          .find((cell) => cell.text === settings.message)
        if (!message) {
          throw new Error('Missing overflow message')
        }
        expect(resolveTableCellStyle(props, message)).toMatchObject({
          align,
          vAlign,
        })
        expect(home.height).toBeCloseTo(baseline.height, 3)
        const html = renderTableHtml(props, {
          elementHeightMm: home.height,
          elementWidthMm: home.width,
        })
        expect(html).toContain(`text-align: ${align}`)
        expect(html).toContain(`vertical-align: ${vAlign}`)
        const text = vi.fn()
        await tableElement.toPdf({
          draw: { line: vi.fn(), rect: vi.fn(), text },
          node: home,
          props,
        } as unknown as PdfElementContext)
        expect(
          text.mock.calls.find(([cell]) => cell.text === settings.message)?.[0],
        ).toMatchObject({ align, verticalAlign: vAlign })
        expect(
          result.document.pages[1].elements[1].props.cellOverrides,
        ).toEqual(table.props.cellOverrides)
        if (scope === 'remaining') {
          expect(props.cellOverrides?.['0:0']).toEqual({
            color: '#123456',
            vAlign: 'middle',
          })
        }
        expect(JSON.stringify(document)).toBe(original)
      }
    },
  )

  it('keeps the natural content height and reports capacity when retained details and the message do not fit', () => {
    const { document, table } = fixture('remaining')
    table.height = 15
    const result = expandDocument(document, input(10))
    const home = result.document.pages[0].elements[0]
    const props = normalizeTableProps(home.props) as unknown as TableProps
    const natural = buildTableLayout(
      { ...props, heightFill: undefined },
      { elementHeightMm: home.height, elementWidthMm: home.width },
    )
    expect(home.height).toBeCloseTo(natural.heightMm, 3)
    expect(home.height).toBeGreaterThan(table.height)
    expect(props.rows).toHaveLength(9)
    expect(
      result.warnings.some((warning) => warning.includes('预留空间')),
    ).toBe(true)
  })

  it.each(['auto', 'fixed'] as const)(
    'preserves the home design height in %s mode without adding rows',
    (heightMode) => {
      const { document, table } = fixture()
      table.height = 100
      table.props.heightMode = heightMode
      const original = JSON.stringify(document)
      const result = expandDocument(document, input(30))
      const home = result.document.pages[0].elements[0]
      const props = normalizeTableProps(home.props) as unknown as TableProps
      const layout = buildTableLayout(props, {
        elementHeightMm: home.height,
        elementWidthMm: home.width,
      })
      expect(home.height).toBeCloseTo(100, 3)
      expect(layout.heightMm).toBeCloseTo(home.height, 3)
      expect(props.rows).toEqual([['以明细为准', '']])
      expect(layout.rows.filter((row) => row.kind === 'body')).toHaveLength(1)
      expect(
        result.document.pages
          .slice(1)
          .flatMap((page) =>
            page.elements
              .filter((node) => Array.isArray(node.props.rows))
              .flatMap((node) => node.props.rows),
          ),
      ).toHaveLength(30)
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it('keeps retained detail rows at natural height and allocates surplus only to the message', () => {
    const { document, table } = fixture('remaining')
    table.height = 120
    const result = expandDocument(document, input(10))
    const home = result.document.pages[0].elements[0]
    const props = normalizeTableProps(home.props) as unknown as TableProps
    const layout = buildTableLayout(props, {
      elementHeightMm: home.height,
      elementWidthMm: home.width,
    })
    const natural = buildTableLayout(
      { ...props, heightFill: undefined },
      { elementHeightMm: home.height, elementWidthMm: home.width },
    )
    const body = layout.rows.filter((row) => row.kind === 'body')
    const naturalBody = natural.rows.filter((row) => row.kind === 'body')
    expect(body.slice(0, 8).map((row) => row.heightMm)).toEqual(
      naturalBody.slice(0, 8).map((row) => row.heightMm),
    )
    expect(body[8].heightMm).toBeGreaterThan(naturalBody[8].heightMm)
    expect(layout.heightMm).toBeCloseTo(120, 3)
  })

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
    expect(fields.map((field) => field.key)).toEqual(
      expect.arrayContaining([
        'columns',
        'headerVisible',
        'fontSize',
        'pagination.fixedRows',
        'pagination.rowsPerPage',
        'pagination.repeatHeader',
        'pagination.fillEmptyRows',
        'summary.enabled',
      ]),
    )
    expect(
      fields.find((field) => field.key === 'columns')?.binding,
    ).toBeUndefined()
    expect(
      getContextInspectorSections(sections, document, table, elementRegistry),
    ).toBe(sections)
  })

  it('persists independent presentation settings while retaining source data and structure', () => {
    const { document, layout, table, target } = fixture()
    layout.owner = { elementId: table.id, purpose: 'overflow' }
    layout.requiredElements = [{ elementId: target.id, type: target.type }]
    const sections = getContextInspectorSections(
      tableElement.inspectorSections,
      document,
      target,
      elementRegistry,
    )
    const fields = sections.flatMap((section) => section.fields)
    for (const [key, value] of [
      ['fontSize', 12],
      ['headerVisible', false],
      ['pagination.fixedRows', true],
      ['pagination.rowsPerPage', 3],
      ['pagination.repeatHeader', false],
      ['summary.enabled', true],
      ['summary.position', 'top'],
    ] as const) {
      const field = fields.find((item) => item.key === key)
      if (!field?.value) {
        throw new Error(`Missing continuation field ${key}`)
      }
      Object.assign(target, field.value.set(target, value))
      Object.assign(
        target,
        resolvePageExtensionNode(document, target, elementRegistry),
      )
    }
    table.props.color = '#345678'
    const result = expandDocument(
      deserializeDocument(JSON.parse(JSON.stringify(document))).document,
      input(10),
    )
    const detailPages = result.document.pages.slice(1)
    expect(
      detailPages.map(
        (page) => (page.elements[1].props.rows as unknown[]).length,
      ),
    ).toEqual([3, 3, 3, 1])
    expect(detailPages[0].elements[1].props).toMatchObject({
      color: '#345678',
      fontSize: 12,
      headerVisible: false,
      summary: { position: 'top' },
    })
    expect(
      detailPages.flatMap((page) => page.elements[1].props.rows),
    ).toHaveLength(10)
    expect(
      (detailPages[0].elements[1].props.columns as TableProps['columns'])[0]
        .title,
    ).toBe('名称')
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
    if (capability === 'paginate') {
      expect(result.document.pages[0].elements.map((node) => node.id)).toEqual([
        healthy.id,
      ])
    }
    expect(
      result.document.pages[0].elements.find((node) => node.id === healthy.id)
        ?.visible,
    ).toBe(true)
  },
)
