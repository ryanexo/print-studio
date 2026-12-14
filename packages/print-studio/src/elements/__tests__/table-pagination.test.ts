import { beforeEach, describe, expect, it } from 'vitest'

import type { TableProps } from '../table/table-style'

import { registerBuiltinElements } from '..'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../../core/data-context'
import {
  expandDocument,
  expandDocumentForPreview,
} from '../../core/document-expand'
import {
  createElement,
  createPage,
  createTemplate,
} from '../../core/document-model'
import { elementRegistry } from '../../core/element-registry'
import { round } from '../../core/units'
import { tableElement } from '../definitions/table-element'
import { buildTableLayout, splitTableChunks } from '../table/table-layout'
import { resolveTableMerges } from '../table/table-merges'
import { renderTableHtml } from '../table/table-render'
import {
  normalizeTableMergeRules,
  normalizeTableProps,
  resolveTableNaturalHeightMm,
} from '../table/table-style'

function createProps(): TableProps {
  return tableElement.createProps() as unknown as TableProps
}

beforeEach(registerBuiltinElements)

describe('table merge rules', () => {
  it('groups consecutive source records by composite fields, not formatted display values', () => {
    const props = createProps()
    props.rows = [['same'], ['same'], ['same'], ['same']]
    props.sourceRows = [
      { amount: 1.01, group: { id: 'A' } },
      { amount: 1.01, group: { id: 'A' } },
      { amount: 1.02, group: { id: 'A' } },
      { amount: 1.02, group: { id: 'B' } },
    ]
    props.mergeRules = [
      { columns: [0, 1], fields: ['group.id', 'amount'], type: 'fields' },
    ]
    expect(resolveTableMerges(props)).toEqual([
      { col: 0, colspan: 1, row: 0, rowspan: 2 },
      { col: 1, colspan: 1, row: 0, rowspan: 2 },
    ])
  })

  it('does not merge null values or overwrite manually merged anchors', () => {
    const props = createProps()
    props.rows = [
      ['A', 'A'],
      ['A', 'A'],
      ['', 'A'],
      ['', 'A'],
    ]
    props.columns[0].mergeSame = true
    props.columns[1].mergeSame = true
    props.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 1 }]
    expect(resolveTableMerges(props)).toEqual([
      { col: 0, colspan: 2, row: 0, rowspan: 1 },
      { col: 1, colspan: 1, row: 1, rowspan: 3 },
    ])
  })

  it('normalizes configuration rules without retaining executable metadata', () => {
    expect(
      normalizeTableMergeRules([
        null,
        { columns: [0], type: 'unknown' },
        { type: 'fields' },
        {
          columns: [0, -1, 1.5, '1'],
          fields: ['group', null],
          handler: 'old',
          options: {},
          type: 'fields',
        },
      ]),
    ).toEqual([{ columns: [0], fields: ['group'], type: 'fields' }])
    expect(normalizeTableMergeRules(undefined)).toEqual([])
    expect(normalizeTableMergeRules({})).toEqual([])
  })

  it('keeps raw bound records and formats values only once', () => {
    const props = createProps()
    props.columns[0].bind = 'value'
    props.columns[0].format = { digits: 0, type: 'number' }
    props.columns[0].mergeSame = true
    const node = createElement('table', {
      bindings: { rows: 'items' },
      props: { ...props },
    })
    const resolved = resolveElementNode(
      node,
      createDataContext({ items: [{ value: 1.01 }, { value: 1.02 }] }),
      new WarningCollector(),
    )
    const layout = buildTableLayout(resolved.props as unknown as TableProps, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(layout.rows[1].cells[0].text).toBe('1')
    expect(layout.rows[1].cells[0].rowSpan).toBe(1)
  })
})

describe('table row numbers', () => {
  it.each([true, false])(
    'generates numbers independently of column bindings (bound: %s)',
    (bound) => {
      const node = createElement('table', {
        bindings: bound ? { rows: 'items' } : undefined,
        props: {
          columns: [
            { bind: 'missing', rowNumber: true, title: 'No.', width: 1 },
            { bind: '$rowNumber', title: 'Legacy', width: 1 },
            { bind: 'name', title: 'Name', width: 1 },
          ],
          rows: [
            ['{{ missing }}', 'old', 'A'],
            ['old', 'old', 'B'],
          ],
        },
      })
      const warnings = new WarningCollector()
      const resolved = resolveElementNode(
        node,
        createDataContext({ items: [{ name: 'A' }, { name: 'B' }] }),
        warnings,
      )
      expect(resolved.props.rows).toEqual([
        ['1', '1', 'A'],
        ['2', '2', 'B'],
      ])
      expect(resolved.props.columns).toMatchObject([
        { bind: 'missing', rowNumber: true },
        { bind: undefined, rowNumber: true },
        { bind: 'name' },
      ])
      expect(warnings.list()).toEqual([])
    },
  )

  it('preserves sequence across pages without numbering fill rows', () => {
    const page = createPage(100, 80)
    page.elements.push(
      createElement('table', {
        props: {
          columns: [{ rowNumber: true, title: 'No.', width: 1 }],
          pagination: {
            crossPage: true,
            fillEmptyRows: true,
            fixedRows: true,
            rowsPerPage: 2,
          },
          rows: [[''], [''], ['']],
        },
        width: 80,
      }),
    )
    const { document } = expandDocument(
      { name: 'Test', pages: [page], version: '1.0' },
      {},
    )
    expect(document.pages.map((entry) => entry.elements[0].props.rows)).toEqual(
      [
        [['1'], ['2']],
        [['3'], ['']],
      ],
    )
  })
})

describe('table pagination and headers', () => {
  it('keeps a static table on one page when its rounded position meets the bottom margin', () => {
    const page = createPage(210, 297, 'A4', {
      margins: { bottom: 10, left: 10, right: 10, top: 10 },
    })
    const props = createProps()
    props.headerVisible = false
    props.minRowHeightMm = 8.124
    props.pagination.positionMode = 'flow'
    props.rows = [['First'], ['Last']]
    const height = resolveTableNaturalHeightMm(props, 120)
    const table = createElement('table', {
      height,
      props: { ...props },
      width: 120,
      x: 20,
      y: round(287 - height),
    })
    expect(table.y + table.height).toBeGreaterThan(287)
    page.elements = [table]
    const document = { name: 'Snapped table', pages: [page], version: '1' }

    const snapped = expandDocument(document, {})
    expect(snapped.warnings).toEqual([])
    expect(snapped.document.pages).toHaveLength(1)
    expect(snapped.document.pages[0].elements[0].props.rows).toEqual(props.rows)
  })

  it('keeps the last-page summary with all rows within layout rounding precision', () => {
    const props = createProps()
    props.rows = [['First'], ['Last']]
    props.summary.enabled = true
    const { heightMm } = buildTableLayout(props, {
      elementHeightMm: 0,
      elementWidthMm: 120,
    })

    expect(splitTableChunks(props, heightMm - 0.004)).toBeNull()
    expect(splitTableChunks(props, heightMm - 0.02)).toHaveLength(2)
  })

  it('skips an unrenderable table without adding pages or changing healthy elements', () => {
    const page = createPage(100, 50)
    const table = createElement('table', { height: 1, y: 49.9 })
    const healthy = createElement('text', { props: { text: 'healthy' } })
    page.elements = [table, healthy]
    const source = { name: 'Recovery', pages: [page], version: '1' }
    const original = JSON.stringify(source)
    const result = expandDocument(source, {})
    expect(result.document.pages).toHaveLength(1)
    expect(result.document.pages[0].elements.map((node) => node.id)).toEqual([
      healthy.id,
    ])
    expect(result.warnings.join()).toContain('无法安全分页')
    expect(JSON.stringify(source)).toBe(original)
  })

  it.each([
    { bound: false, mode: 'fixed', rowCounts: [3, 7, 7, 6], rowsPerPage: 0 },
    { bound: true, mode: 'fixed', rowCounts: [3, 7, 7, 6], rowsPerPage: 0 },
    { bound: false, mode: 'flow', rowCounts: [3, 9, 9, 2], rowsPerPage: 0 },
    { bound: true, mode: 'flow', rowCounts: [3, 9, 9, 2], rowsPerPage: 0 },
    { bound: true, mode: 'flow', rowCounts: [3, 5, 5, 5, 5], rowsPerPage: 5 },
  ] as const)(
    'limits only the first page to the design height ($mode, bound: $bound, row limit: $rowsPerPage)',
    ({ bound, mode, rowCounts, rowsPerPage }) => {
      const props = createProps()
      props.headerVisible = false
      props.minRowHeightMm = 10
      props.pagination.positionMode = mode
      props.pagination.fixedRows = rowsPerPage > 0
      props.pagination.rowsPerPage = rowsPerPage
      props.rows = Array.from({ length: 23 }, (_, index) => {
        return [String(index), '', '']
      })
      props.columns[0].bind = 'value'
      const node = {
        ...createElement('table', {
          bindings: bound ? { rows: 'items' } : undefined,
          props: { ...props },
          y: 20,
        }),
        height: 35,
      }
      const page = createPage(100, 105, 'Page', {
        margins: { bottom: 7, left: 0, right: 0, top: 5 },
      })
      page.elements = [node]
      const result = expandDocument(
        { name: 'Test', pages: [page], version: '1.0' },
        {
          items: props.rows.map((row) => {
            return { value: row[0] }
          }),
        },
      )
      const tables = result.document.pages.map((output) => {
        return output.elements[0]
      })
      expect(result.warnings).toEqual([])
      expect(tables).toHaveLength(rowCounts.length)
      expect(tables.flatMap((table) => table.props.rows)).toEqual(props.rows)
      expect(tables[0].height).toBeLessThanOrEqual(node.height)
      expect(tables[1].height).toBeGreaterThan(node.height)
      for (const [index, table] of tables.entries()) {
        expect(table.props.rows).toHaveLength(rowCounts[index])
        expect(table.y).toBe(index > 0 && mode === 'flow' ? 5 : 20)
        expect(table.y + table.height).toBeLessThanOrEqual(98.001)
      }
      expect(node.height).toBe(35)
      expect(node.props.boxHeightMm).toBeUndefined()
    },
  )

  it.each([0, -1, NaN, Infinity, 'invalid'])(
    'falls back to the node height for an invalid derived height: %s',
    (boxHeightMm) => {
      const props = createProps()
      props.headerVisible = false
      props.minRowHeightMm = 10
      props.rows = Array.from({ length: 8 }, (_, index) => [String(index)])
      const page = createPage(100, 100)
      page.elements = [
        {
          ...createElement('table', { props: { ...props } }),
          height: 35,
          props: { ...props, boxHeightMm },
        },
      ]
      const result = expandDocument(
        { name: 'Test', pages: [page], version: '1.0' },
        {},
      )
      expect(
        result.document.pages.map((output) => {
          return (output.elements[0].props.rows as string[][]).length
        }),
      ).toEqual([3, 5])
    },
  )

  it('inherits missing facing-page margins when flowing a table across pages', () => {
    const props = createProps()
    props.headerVisible = false
    props.minRowHeightMm = 10
    props.rows = Array.from({ length: 18 }, (_, index) => [String(index)])
    props.pagination.positionMode = 'flow'
    const margins = { bottom: 12, left: 15, right: 15, top: 20 }
    const template = createTemplate('Facing', {
      height: 80,
      margins,
      width: 100,
    })
    template.facingPages = true
    template.evenPage = createPage(100, 80, 'Even')
    const page = createPage(100, 80)
    page.templateId = template.id
    page.elements = [createElement('table', { props: { ...props }, y: 30 })]
    template.page.elements = [
      createElement('text', { props: { text: 'Header' } }),
    ]
    template.evenPage.elements = [
      createElement('text', { props: { text: 'Even header' } }),
    ]
    const title = createElement('text', { props: { text: 'Title' } })
    page.elements.unshift(title)
    const document = {
      name: 'Test',
      pages: [page],
      templates: [template],
      version: '1.0',
    }
    const original = JSON.stringify(document)
    const expanded = expandDocument(document, {}).document
    expect(expanded.pages.length).toBeGreaterThan(2)
    expect(
      expanded.pages[0].elements.find((node) => node.type === 'table')?.y,
    ).toBe(30)
    expect(
      expanded.pages
        .flatMap((output) => output.elements)
        .filter((node) => node.id === title.id),
    ).toHaveLength(1)
    for (const [index, output] of expanded.pages.entries()) {
      expect(output.elements[0].props.text).toBe(
        index % 2 === 0 ? 'Header' : 'Even header',
      )
    }
    for (const output of expanded.pages.slice(1)) {
      expect(output.margins).toEqual(margins)
      const fragment = output.elements.find((node) => node.type === 'table')
      if (!fragment) {
        throw new Error('Missing table fragment')
      }
      expect(fragment.y).toBe(20)
      expect(fragment.y + fragment.height).toBeLessThanOrEqual(68.001)
    }
    expect(
      expanded.pages.flatMap((output) =>
        output.elements
          .filter((node) => node.type === 'table')
          .flatMap((node) => node.props.rows),
      ),
    ).toEqual(props.rows)
    expect(JSON.stringify(document)).toBe(original)
  })

  it('paginates a table alongside a repeat group without copying it onto group pages', () => {
    const props = createProps()
    props.headerVisible = false
    props.minRowHeightMm = 10
    props.rows = Array.from({ length: 12 }, (_, index) => [String(index)])
    props.pagination.positionMode = 'flow'
    const template = createTemplate('Facing', { height: 60, width: 100 })
    template.facingPages = true
    template.evenPage = createPage(100, 40, 'Even', {
      margins: { bottom: 10, left: 0, right: 0, top: 10 },
    })
    const page = createPage()
    page.templateId = template.id
    const table = createElement('table', {
      props: { ...props },
      width: 30,
      x: 5,
      y: 10,
    })
    const member = createElement('rect', {
      height: 20,
      width: 10,
      x: 60,
      y: 10,
    })
    page.elements = [table, member]
    const result = expandDocument(
      {
        name: 'Combined',
        pages: [page],
        repeatGroups: [
          {
            collection: 'items',
            columns: 1,
            direction: 'vertical',
            elementIds: [member.id],
            gapX: 0,
            gapY: 0,
            id: 'group',
            name: 'Group',
            pageId: page.id,
          },
        ],
        templates: [template],
        version: '1.0',
      },
      { items: [{}, {}, {}] },
    )
    const tableNodes = result.document.pages.flatMap((output) => {
      return output.elements.filter((node) => node.type === 'table')
    })
    expect(tableNodes.flatMap((node) => node.props.rows)).toEqual(props.rows)
    for (const output of result.document.pages) {
      for (const node of output.elements) {
        expect(node.y + node.height).toBeLessThanOrEqual(
          output.height - (output.margins?.bottom ?? 0) + 0.001,
        )
      }
    }
  })

  it.each([
    { evenRows: 3, oddRows: 5, positionMode: 'fixed' },
    { evenRows: 2, oddRows: 6, positionMode: 'flow' },
  ] as const)(
    'uses each facing output layout in print and batched preview ($positionMode)',
    async ({ evenRows, oddRows, positionMode }) => {
      const props = createProps()
      props.headerVisible = false
      props.minRowHeightMm = 10
      props.rows = Array.from({ length: 67 }, (_, index) => [String(index)])
      props.pagination.positionMode = positionMode
      const template = createTemplate('Facing', { height: 62, width: 100 })
      template.facingPages = true
      template.evenPage = createPage(100, 54, 'Even', {
        margins: { bottom: 10, left: 0, right: 0, top: 15 },
      })
      const page = createPage()
      page.templateId = template.id
      page.elements = [
        {
          ...createElement('table', { props: { ...props }, x: 5, y: 10 }),
          height: 35,
        },
      ]
      const document = {
        name: 'Facing',
        pages: [page],
        templates: [template],
        version: '1.0',
      }
      const original = JSON.stringify(document)
      const result = expandDocument(document, {})
      const preview = await expandDocumentForPreview(
        document,
        {},
        elementRegistry,
      )
      const layouts = (output: typeof result) => {
        return output.document.pages.map(({ elements: [table] }) => {
          return { height: table.height, rows: table.props.rows, y: table.y }
        })
      }
      expect(result.warnings).toEqual([])
      expect(preview.warnings).toEqual(result.warnings)
      expect(layouts(preview)).toEqual(layouts(result))
      expect(result.document.pages).toHaveLength(17)
      expect(
        result.document.pages.flatMap(
          (output) => output.elements[0].props.rows,
        ),
      ).toEqual(props.rows)
      for (const [index, output] of result.document.pages.entries()) {
        const node = output.elements[0]
        expect(node.props.rows).toHaveLength(
          index === 0 ? 3 : [oddRows, evenRows][index % 2],
        )
        const expectedY =
          index > 0 && positionMode === 'flow' ? (output.margins?.top ?? 0) : 10
        expect(node.y).toBe(expectedY)
        expect(node.y + node.height).toBeLessThanOrEqual(
          output.height - (output.margins?.bottom ?? 0) + 0.001,
        )
      }
      expect(JSON.stringify(document)).toBe(original)
    },
  )

  it('preserves a fixed continuation position inside the top margin', () => {
    const props = createProps()
    props.headerVisible = false
    props.minRowHeightMm = 10
    props.rows = Array.from({ length: 8 }, () => ['A'])
    props.pagination.positionMode = 'fixed'
    const page = createPage(100, 55, 'Page', {
      margins: { bottom: 10, left: 0, right: 0, top: 25 },
    })
    page.elements = [createElement('table', { props: { ...props }, y: 5 })]
    const result = expandDocument(
      { name: 'Test', pages: [page], version: '1.0' },
      {},
    )
    expect(result.document.pages.length).toBeGreaterThan(1)
    expect(
      result.document.pages.every((entry) => entry.elements[0].y === 5),
    ).toBe(true)
  })

  it.each(['fixed', 'flow'] as const)(
    'reserves bottom margins and uses %s continuation origins',
    (mode) => {
      const props = createProps()
      props.headerVisible = false
      props.minRowHeightMm = 10
      props.rows = Array.from({ length: 8 }, (_, index) => [String(index)])
      props.pagination.positionMode = mode
      const node = createElement('table', { props: { ...props }, x: 5, y: 20 })
      const margins = { bottom: 10, left: 5, right: 5, top: 5 }
      const page = createPage(100, 55, 'Page', { margins })
      page.elements = [node]
      const original = JSON.stringify(page)
      const result = expandDocument(
        { name: 'Test', pages: [page], version: '1.0' },
        {},
      )
      const nodes = result.document.pages.map((entry) => entry.elements[0])
      expect(nodes.map((entry) => entry.y)).toEqual(
        mode === 'flow' ? [20, 5, 5] : [20, 20, 20, 20],
      )
      expect(nodes.flatMap((entry) => entry.props.rows)).toEqual(props.rows)
      for (const entry of nodes) {
        expect(entry.y + entry.height).toBeLessThanOrEqual(45.001)
      }
      expect(
        result.document.pages.every(
          (entry) => JSON.stringify(entry.margins) === JSON.stringify(margins),
        ),
      ).toBe(true)
      expect(JSON.stringify(page)).toBe(original)
    },
  )

  it('moves first table data to the top margin when the first page has no capacity', () => {
    const props = createProps()
    props.pagination.positionMode = 'flow'
    props.rows = [['A']]
    const page = createPage(100, 55, 'Page', {
      margins: { bottom: 10, left: 0, right: 0, top: 5 },
    })
    page.elements = [createElement('table', { props: { ...props }, y: 45 })]
    const result = expandDocument(
      { name: 'Test', pages: [page], version: '1.0' },
      {},
    )
    expect(result.document.pages).toHaveLength(2)
    expect(result.document.pages[0].elements[0].height).toBe(0)
    expect(result.document.pages[1].elements[0].y).toBe(5)
  })

  it('moves the first data chunk to the next page when only the continuation has room', () => {
    const props = createProps()
    props.rows = [['A'], ['B']]
    const height = resolveTableNaturalHeightMm(props, 2)
    const chunks = splitTableChunks(props, 1, height)
    expect(chunks).toHaveLength(2)
    expect(chunks?.[0].heightMm).toBe(0)
    expect(chunks?.[1].showHeader).toBe(true)
    expect(chunks?.[1].rows).toHaveLength(2)
    expect(() => {
      splitTableChunks(props, 1, 1, undefined, 120, () => undefined)
    }).toThrow('无法安全分页')
  })

  it.each([
    { scope: 'eachPage', values: ['0.01', '0.01'] },
    { scope: 'lastPage', values: ['0.03'] },
  ] as const)(
    'calculates decimal totals with scope $scope',
    ({ scope, values }) => {
      const page = createPage(100, 80)
      page.elements.push(
        createElement('table', {
          props: {
            pagination: { crossPage: true, fixedRows: true, rowsPerPage: 2 },
            rows: [['0.008'], ['0.008'], ['0.019'], ['invalid']],
            summary: {
              columns: {
                '0': { precision: { digits: 2, rounding: 1 }, type: 'sum' },
              },
              enabled: true,
              scope,
            },
          },
          width: 80,
        }),
      )
      const { document } = expandDocument(
        { name: 'Test', pages: [page], version: '1.0' },
        {},
      )
      expect(document.pages).toHaveLength(2)
      const summaries = document.pages.map((entry) => {
        const props = normalizeTableProps(
          entry.elements[0].props,
        ) as unknown as TableProps
        return props.summary
      })
      expect(
        summaries
          .filter((summary) => summary.enabled)
          .map((summary) => summary.values?.[0]),
      ).toEqual(values)
    },
  )

  it('keeps the last-page summary within physical bounds without losing data', () => {
    const props = createProps()
    props.summary.enabled = true
    props.rows = Array.from({ length: 4 }, (_, index) => {
      return [String(index)]
    })
    const height = resolveTableNaturalHeightMm(
      { ...props, summary: { ...props.summary, enabled: false } },
      2,
    )
    const chunks = splitTableChunks(props, height) ?? []
    expect(
      chunks.flatMap((chunk) => {
        return chunk.rows
      }),
    ).toEqual(props.rows)
    expect(
      chunks.filter((chunk) => {
        return chunk.showSummary
      }),
    ).toHaveLength(1)
    expect(chunks[chunks.length - 1].showSummary).toBe(true)
    expect(
      chunks.every((chunk) => {
        return chunk.heightMm <= height + 0.001
      }),
    ).toBe(true)
  })

  it('advances the last data row when blank rows fill the page before the summary', () => {
    const props = createProps()
    props.rows = [['示例数据 1', '2', '']]
    props.padding = 1.5
    props.headerVisible = false
    props.summary.enabled = true
    props.summary.style = { fontSize: 24 }
    props.summary.columns = {
      0: { text: '汇总{{ $document.pageName }}', type: 'text' },
      1: { text: '', type: 'sum' },
    }
    props.pagination.fillEmptyRows = true
    props.pagination.fixedRows = false
    props.pagination.rowsPerPage = 20

    const chunks = splitTableChunks(props, 18) ?? []
    expect(
      chunks.flatMap((chunk) => chunk.rows).filter((row) => row[0]),
    ).toEqual(props.rows)
    expect(chunks.filter((chunk) => chunk.showSummary)).toHaveLength(1)
    expect(chunks.at(-1)?.showSummary).toBe(true)
    expect(chunks.every((chunk) => chunk.heightMm <= 18.001)).toBe(true)
  })

  it.each(['fixed', 'flow'] as const)(
    'positions %s continuations and clips global merge ranges to each page',
    (mode) => {
      const props = createProps()
      props.minRowHeightMm = 10
      props.headerVisible = false
      props.rows = Array.from({ length: 8 }, (_, index) => {
        return [`row-${index}`, 'x', '']
      })
      props.pagination.positionMode = mode
      props.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 7 }]
      props.cellOverrides = { '3:2': { bold: true } }
      const node = {
        ...createElement('table', { props: { ...props }, x: 4, y: 20 }),
        height: 35,
      }
      const page = createPage(100, 55, 'Page')
      page.elements = [node]
      const original = JSON.stringify(page)
      const result = expandDocument(
        { name: 'Test', pages: [page], version: '1.0' },
        {},
      )
      const nodes = result.document.pages.map((entry) => {
        return entry.elements[0]
      })
      expect(
        nodes.map((entry) => {
          return entry.y
        }),
      ).toEqual(mode === 'flow' ? [20, 0] : [20, 20, 20])
      for (const entry of nodes) {
        expect(entry.y + entry.height).toBeLessThanOrEqual(55.001)
        const layout = buildTableLayout(entry.props as unknown as TableProps, {
          elementHeightMm: entry.height,
          elementWidthMm: entry.width,
        })
        expect(layout.rows[0].cells[0].text).toBe('row-0')
        expect(layout.rows[0].cells[0].rowSpan).toBeLessThanOrEqual(
          layout.rows.length,
        )
      }
      expect(JSON.stringify(page)).toBe(original)
    },
  )

  it('builds and repeats multiple header rows with horizontal and vertical spans', () => {
    const props = createProps()
    props.headerRows = [
      ['Group', '', 'Notes'],
      ['Name', 'Count', ''],
    ]
    props.headerMerges = [
      { col: 0, colspan: 2, row: 0, rowspan: 1 },
      { col: 2, colspan: 1, row: 0, rowspan: 2 },
    ]
    props.pagination.fixedRows = true
    props.pagination.rowsPerPage = 1
    const layout = buildTableLayout(props, {
      elementHeightMm: 60,
      elementWidthMm: 120,
    })
    expect(
      layout.rows.slice(0, 2).map((row) => {
        return row.cells.length
      }),
    ).toEqual([2, 2])
    expect(layout.rows[0].cells[0].colSpan).toBe(2)
    expect(layout.rows[0].cells[1].rowSpan).toBe(2)
    const html = renderTableHtml(props, {
      elementHeightMm: 60,
      elementWidthMm: 120,
    })
    expect(html).toContain('colspan="2"')
    expect(html).toContain('rowspan="2"')
    expect(
      splitTableChunks(props, 100)?.every((chunk) => {
        return chunk.showHeader
      }),
    ).toBe(true)
    expect(resolveTableNaturalHeightMm(props, props.rows.length)).toBeCloseTo(
      layout.heightMm,
      3,
    )
  })

  it('uses the extra continuation capacity when headers are not repeated', () => {
    const props = createProps()
    props.pagination.repeatHeader = false
    props.rows = Array.from({ length: 5 }, () => {
      return ['A']
    })
    const height = resolveTableNaturalHeightMm(props, 2)
    const chunks = splitTableChunks(props, height)
    expect(
      chunks?.map((chunk) => {
        return chunk.rows.length
      }),
    ).toEqual([2, 3])
    expect(
      chunks?.map((chunk) => {
        return chunk.showHeader
      }),
    ).toEqual([true, false])
  })

  it('caps requested fixed rows by the physical height', () => {
    const props = createProps()
    props.pagination.fixedRows = true
    props.pagination.rowsPerPage = 100
    props.rows = Array.from({ length: 5 }, () => {
      return ['A']
    })
    const height = resolveTableNaturalHeightMm(props, 2)
    expect(
      splitTableChunks(props, height)?.map((chunk) => {
        return chunk.rows.length
      }),
    ).toEqual([2, 2, 1])
  })
})

describe('explicit row count modes', () => {
  it('keeps the configured count while automatic mode calculates capacity', () => {
    const props = createProps()
    props.rows = Array.from({ length: 8 }, () => ['商品', '1', '说明'])
    props.pagination = { ...props.pagination, fixedRows: true, rowsPerPage: 2 }
    expect(
      splitTableChunks(props, 200)?.map((chunk) => chunk.rows.length),
    ).toEqual([2, 2, 2, 2])
    props.pagination.fixedRows = false
    expect(splitTableChunks(props, 200)).toBeNull()
    expect(props.pagination.rowsPerPage).toBe(2)
  })
  it('uses automatic mode by default regardless of the configured count', () => {
    const defaults = normalizeTableProps({
      pagination: { rowsPerPage: 5 },
    }) as unknown as TableProps
    const automatic = normalizeTableProps({
      pagination: { fixedRows: false, rowsPerPage: 5 },
    }) as unknown as TableProps
    expect(defaults.pagination.fixedRows).toBe(false)
    expect(automatic.pagination).toMatchObject({
      fixedRows: false,
      rowsPerPage: 5,
    })
  })
})
