import { describe, expect, it } from 'vitest'

import type { TableProps } from '../table/table-style'

import { tableElement } from '../definitions/table-element'
import { applyTableColumns, planTableColumns } from '../table/table-column-sync'
import { resolveColumnWidthsMm } from '../table/table-layout'
import { renderTableHtml } from '../table/table-render'
import {
  changeTableHeaderMode,
  equalizeTableColumns,
  fitTableColumns,
  insertTableColumn,
  insertTableColumns,
  reindexTableColumns,
  reindexTableRows,
  remapTableMerges,
  removeTableRow,
  resizeTableColumnPair,
  resizeTableColumns,
  restoreStaticBody,
  suspendStaticBody,
  tableCellSelection,
  tableHeaderRows,
} from '../table/table-structure'

function createProps(): TableProps {
  return tableElement.createProps() as unknown as TableProps
}

describe('table header modes', () => {
  it('initializes a custom header without changing its appearance or mutating titles', () => {
    const props = createProps()
    const rows = tableHeaderRows(props)
    const patch = changeTableHeaderMode(props, true)
    expect(patch.headerRows).toEqual(rows)
    expect(patch.headerRows?.[0]).not.toBe(rows[0])
    expect(props.headerRows).toBeUndefined()
  })

  it('recognizes existing custom rows and restores title-based headers explicitly', () => {
    const props = createProps()
    props.headerRows = [
      ['Group', '', 'Notes'],
      ['Name', 'Count', ''],
    ]
    expect(tableHeaderRows(props)).toBe(props.headerRows)
    const restored = { ...props, ...changeTableHeaderMode(props, false) }
    expect(tableHeaderRows(restored)).toEqual([
      props.columns.map((column) => {
        return column.title
      }),
    ])
    expect(restored.headerMerges).toBeUndefined()
  })
})

describe('safe row reordering', () => {
  it('remaps row spans and styles without changing the source', () => {
    const props = createProps()
    props.rows = [['First'], ['Second'], ['Third']]
    const merge = { col: 0, colspan: 1, row: 0, rowspan: 2 }
    props.merges = [merge]
    props.cellOverrides = { '0:0': { bold: true }, '2:0': { bold: false } }
    expect(reindexTableRows(props, 'body', [0, -1, 1, 2])).toBeNull()
    expect(reindexTableRows(props, 'body', [0, 2, 1])).toBeNull()
    const patch = reindexTableRows(props, 'body', [2, -1, 0, 1])
    expect(patch?.rows).toEqual([
      ['Third'],
      props.columns.map(() => ''),
      ['First'],
      ['Second'],
    ])
    expect(patch?.merges).toEqual([{ ...merge, row: 2 }])
    expect(patch?.cellOverrides).toEqual({
      '0:0': { bold: false },
      '2:0': { bold: true },
    })
    expect(props.merges).toEqual([merge])
  })

  it('preserves header merges and remaps remaining body style overrides on deletion', () => {
    const props = createProps()
    props.headerRows = [['A'], ['B'], ['C']]
    props.headerMerges = [{ col: 0, colspan: 1, row: 0, rowspan: 2 }]
    props.rows = [['A'], ['B'], ['C']]
    props.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 2 }]
    props.cellOverrides = { '1:0': { bold: true }, '2:0': { color: '#123456' } }

    expect(removeTableRow(props, 'header', 1)).toBeNull()
    expect(removeTableRow(props, 'header', 2)?.headerRows).toEqual([
      ['A'],
      ['B'],
    ])
    expect(removeTableRow(props, 'body', 1)).toEqual({
      cellOverrides: { '1:0': { color: '#123456' } },
      merges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
      rows: [['A'], ['C']],
    })
  })
})

describe('safe column reordering', () => {
  const merges = [{ col: 0, colspan: 2, row: 0, rowspan: 1 }]

  it('rejects splitting or reversing a merged header', () => {
    expect(remapTableMerges(merges, [0, 2, 1])).toBeNull()
    expect(remapTableMerges(merges, [1, 0, 2])).toBeNull()
  })

  it('preserves a contiguous merge when other columns move', () => {
    expect(remapTableMerges(merges, [2, 0, 1])).toEqual([
      { col: 1, colspan: 2, row: 0, rowspan: 1 },
    ])
  })

  it('remaps data, headers, rules, overrides and summaries together without mutating the document', () => {
    const props = createProps()
    props.headerRows = [['A', 'B', 'C']]
    props.mergeRules = [{ columns: [0, 2], fields: ['group'], type: 'fields' }]
    props.summary.columns = {
      0: { type: 'sum' },
      2: { text: 'Total', type: 'text' },
    }
    props.cellOverrides = { '0:0': { bold: true }, '0:2': { color: '#ff0000' } }
    const result = reindexTableColumns(props, [2, 0, 1])
    expect(result?.headerRows).toEqual([['C', 'A', 'B']])
    expect(result?.rows[0]).toEqual(['', '示例数据 1', '2'])
    expect(result?.mergeRules?.[0].columns).toEqual([1, 0])
    expect(result?.summary.columns).toEqual({
      0: { text: 'Total', type: 'text' },
      1: { type: 'sum' },
    })
    expect(result?.cellOverrides).toEqual({
      '0:0': { color: '#ff0000' },
      '0:1': { bold: true },
    })
    expect(props.headerRows).toEqual([['A', 'B', 'C']])
  })

  it('blocks deleting merged columns but allows deleting an unrelated column', () => {
    const props = createProps()
    props.headerMerges = merges
    expect(reindexTableColumns(props, [1, 2])).toBeNull()
    expect(reindexTableColumns(props, [0, 1])?.headerMerges).toEqual(merges)
  })

  it('remaps the inactive static body without leaking static values into the dynamic rows', () => {
    const props = createProps()
    props.rows = []
    props.staticBody = {
      cellOverrides: { '0:1': { bold: true } },
      merges,
      rows: [['A', 'B', 'C']],
    }
    const next = reindexTableColumns(props, [2, 0, 1])
    expect(next?.rows).toEqual([])
    expect(next?.staticBody).toEqual({
      cellOverrides: { '0:2': { bold: true } },
      merges: [{ ...merges[0], col: 1 }],
      rows: [['C', 'A', 'B']],
    })
    expect(reindexTableColumns(props, [1, 2])).toBeNull()
  })

  it('also protects merged data cells from unsafe reordering', () => {
    const props = createProps()
    props.merges = merges
    expect(reindexTableColumns(props, [0, 2, 1])).toBeNull()
  })
})

describe('header range selection', () => {
  it('expands the range to include complete intersecting merges', () => {
    const range = tableCellSelection({ col: 1, row: 1 }, { col: 2, row: 1 }, [
      { col: 0, colspan: 2, row: 0, rowspan: 2 },
    ])
    expect(range).toEqual({ col: 0, colspan: 3, row: 0, rowspan: 2 })
  })
})

describe('column addition', () => {
  it('fills an empty table when the first column is added', () => {
    const table = createProps()
    table.columns = []
    const next = insertTableColumn(table, 120, 'First')
    expect(next?.columns).toEqual([
      { title: 'First', width: 1, widthMode: 'weight' },
    ])
  })

  it('caps the new column width and keeps existing columns proportional', () => {
    const props = createProps()
    const added = insertTableColumn(props, 120, 'New')
    expect(added?.columns.slice(0, 3)).toEqual(props.columns)
    expect(added?.columns.at(-1)).toEqual({
      title: 'New',
      width: 20,
      widthMode: 'fixed',
    })
    const widths = resolveColumnWidthsMm(added ?? props, 120)
    expect(widths[0] / widths[1]).toBeCloseTo(2, 2)
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(120)
  })

  it('uses available weight space before shrinking fixed and percentage columns', () => {
    const props = createProps()
    props.columns = [
      { title: 'SKU', width: 30, widthMode: 'fixed' },
      { title: 'Qty', width: 25, widthMode: 'percent' },
      { title: 'Notes', width: 1, widthMode: 'weight' },
    ]
    const added = insertTableColumns(props, 120, [
      { bind: 'price', title: 'Price' },
      { bind: 'amount', title: 'Amount' },
    ])
    expect(added?.columns.slice(0, 3)).toEqual(props.columns)
    expect(resolveColumnWidthsMm(added ?? props, 120)).toEqual([
      30, 30, 20, 20, 20,
    ])
  })

  it('sizes a batch using the final count and fills bound custom headers in order', () => {
    const props = createProps()
    props.headerRows = [['A', 'B', 'C']]
    const added = insertTableColumns(props, 60, [
      { bind: 'd', title: 'D' },
      { bind: 'e', title: 'E' },
    ])
    expect(added?.columns.slice(3)).toEqual([
      { bind: 'd', title: 'D', width: 12, widthMode: 'fixed' },
      { bind: 'e', title: 'E', width: 12, widthMode: 'fixed' },
    ])
    expect(added?.headerRows).toEqual([['A', 'B', 'C', 'D', 'E']])
  })

  it('shares width with a new column when fixed and percentage columns fill the table', () => {
    const props = createProps()
    props.columns = [
      { minWidthMm: 55, title: 'A', width: 60, widthMode: 'fixed' },
      { title: 'B', width: 50, widthMode: 'percent' },
    ]
    props.rows = [['A', 'B']]
    const added = insertTableColumn(props, 120, 'New')
    expect(added).not.toBeNull()
    if (!added) {
      throw new Error('Missing new column')
    }
    expect(added.rows).toEqual([['A', 'B', '']])
    expect(added.columns.map((column) => column.widthMode)).toEqual([
      'fixed',
      'percent',
      'fixed',
    ])
    const widths = resolveColumnWidthsMm(added, 120)
    expect(widths[0]).toBeGreaterThanOrEqual(55)
    expect(widths[2]).toBe(20)
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(120)
    expect(resolveColumnWidthsMm(props, 120)).toEqual([60, 60])
  })

  it('gives the new column usable width even if existing columns cannot shrink', () => {
    const props = createProps()
    props.columns = [
      { minWidthMm: 60, title: 'A', width: 60, widthMode: 'fixed' },
      { minWidthMm: 60, title: 'B', width: 60, widthMode: 'fixed' },
    ]
    const added = insertTableColumn(props, 120, 'New')
    expect(added?.columns).toEqual([
      ...props.columns,
      { title: 'New', width: 20, widthMode: 'fixed' },
    ])
  })

  it('inserts blanks and shifts a contiguous merge and other column data together', () => {
    const props = createProps()
    const merge = { col: 1, colspan: 2, row: 0, rowspan: 1 }
    props.headerRows = [['A', 'B', 'C']]
    props.headerMerges = [merge]
    props.summary.columns = { 1: { type: 'sum' } }
    props.cellOverrides = { '0:2': { bold: true } }
    props.rows = [['A1', 'B1', 'C1']]
    props.staticBody = {
      cellOverrides: {},
      merges: [merge],
      rows: [['A0', 'B0', 'C0']],
    }

    const inserted = insertTableColumn(props, 120, 'New', 1)

    expect(inserted?.columns[1]?.title).toBe('New')
    expect(inserted?.headerRows).toEqual([['A', '', 'B', 'C']])
    expect(inserted?.headerMerges).toEqual([{ ...merge, col: 2 }])
    expect(inserted?.rows).toEqual([['A1', '', 'B1', 'C1']])
    expect(inserted?.staticBody).toMatchObject({
      merges: [{ ...merge, col: 2 }],
      rows: [['A0', '', 'B0', 'C0']],
    })
    expect(inserted?.summary.columns).toEqual({ 2: { type: 'sum' } })
    expect(inserted?.cellOverrides).toEqual({ '0:3': { bold: true } })
    expect(insertTableColumn(props, 120, 'New', 2)).toBeNull()
    expect(
      insertTableColumn({ ...props, headerMerges: [] }, 120, 'New', 2),
    ).toBeNull()
  })
})

describe('column resize', () => {
  it('resizes the last column without redistributing the resolved widths', () => {
    const props = createProps()
    props.columns = [
      { title: 'Weight', width: 2, widthMode: 'weight' },
      { title: 'Percent', width: 25, widthMode: 'percent' },
      { title: 'Last', width: 1, widthMode: 'weight' },
    ]
    const widths = resolveColumnWidthsMm(props, 120)
    const columns = resizeTableColumns(props.columns, widths, [2], 15)

    expect(resolveColumnWidthsMm({ ...props, columns }, 120)).toEqual([
      60, 30, 45,
    ])
    expect(columns[1]).toMatchObject({ width: 30, widthMode: 'fixed' })
    expect(columns[2]).toMatchObject({ width: 45, widthMode: 'fixed' })
    expect(resizeTableColumns(props.columns, widths, [2], 0)).toBe(
      props.columns,
    )
  })

  it('clamps an only column at both bounds without changing its initial value at a blocked edge', () => {
    const props = createProps()
    props.columns = [
      { maxWidthMm: 80, minWidthMm: 10, title: 'Only', width: 40 },
    ]
    expect(resizeTableColumns(props.columns, [40], [0], -100)[0].width).toBe(10)
    expect(resizeTableColumns(props.columns, [40], [0], 100)[0].width).toBe(80)
    expect(resizeTableColumns(props.columns, [10], [0], -100)).toBe(
      props.columns,
    )
  })

  it('preserves total width and clamps both adjacent columns', () => {
    const props = createProps()
    props.columns[0].maxWidthMm = 55
    props.columns[1].minWidthMm = 20
    const result = resizeTableColumnPair(props.columns, [40, 30, 50], 0, 100)
    expect(
      result.map((column) => {
        return column.width
      }),
    ).toEqual([50, 20, 50])
    expect(
      result.every((column) => {
        return column.widthMode === 'fixed'
      }),
    ).toBe(true)
    expect(props.columns[0].width).toBe(2)
  })

  it('limits shrinking in both directions without enlarging an already narrow column', () => {
    const columns = createProps().columns
    const left = resizeTableColumnPair(columns, [40, 30, 50], 0, -100, 10)
    const right = resizeTableColumnPair(columns, [40, 30, 50], 0, 100, 10)
    const narrow = resizeTableColumnPair(columns, [5, 30, 50], 0, -100, 10)

    expect(left.map((column) => column.width)).toEqual([10, 60, 50])
    expect(right.map((column) => column.width)).toEqual([60, 10, 50])
    expect(narrow).toBe(columns)
  })
})

describe('header style inheritance', () => {
  it('lets an explicit header weight override the column while leaving body weight unchanged', () => {
    const props = createProps()
    props.headerBold = false
    props.columns[0].bold = true
    props.columns[0].bodyStyle = { bold: true }
    const html = renderTableHtml(props, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(html.match(/<th\b[^>]*>/)?.[0]).toMatch(/font-weight:\s*400/)
    expect(html.match(/<td\b[^>]*>/)?.[0]).toMatch(/font-weight:\s*700/)
  })
})

describe('table column synchronization', () => {
  const options = { append: false, keepManual: false, keepNumbers: true }
  const fields = ['code', 'prices[0].value', 'name'].map((bind) => {
    return { bind, title: bind }
  })

  it('preserves order, duplicate displays and mapped metadata across source changes', () => {
    const table = createProps()
    table.columns = [
      { rowNumber: true, title: '#', width: 10, widthMode: 'fixed' },
      { bind: 'old', title: 'Old', width: 1 },
      { bind: 'name', title: 'Custom', width: 2 },
      { bind: 'name', display: { type: 'barcode' }, title: 'Code', width: 1 },
      { bind: 'prices.0.value', title: 'Price', width: 1 },
      { title: 'Manual', width: 1 },
    ]
    table.summary.columns = { 4: { type: 'sum' } }
    table.mergeRules = [{ columns: [1, 2, 4], type: 'fields' }]
    const bindings = [
      '$rowNumber',
      'old',
      'name',
      'name',
      'prices.0.value',
      undefined,
    ]
    const plan = planTableColumns(bindings, fields, options)
    expect(plan).toEqual({
      inserted: [fields[0]],
      removed: 2,
      retained: [0, 2, 3, 4],
    })
    const result = applyTableColumns(table, 120, plan)
    expect(result?.columns.slice(0, 4)).toEqual(
      plan.retained.map((i) => table.columns[i]),
    )
    expect(result?.columns[4].bind).toBe('code')
    expect(result?.summary.columns).toEqual({ 3: { type: 'sum' } })
    expect(result?.mergeRules).toEqual([{ columns: [1, 3], type: 'fields' }])
    expect(
      planTableColumns(bindings, fields, {
        ...options,
        keepManual: true,
        keepNumbers: false,
      }).retained,
    ).toEqual([2, 3, 4, 5])
    const append = planTableColumns(bindings, fields.slice(1), {
      ...options,
      append: true,
    })
    expect(applyTableColumns(table, 120, append)).toBe(table)
  })

  it('restores static structure after replacing all columns, editing and reloading', () => {
    const table = createProps()
    table.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 1 }]
    table.cellOverrides = { '0:1': { bold: true } }
    const pending = suspendStaticBody(table, 120)
    const plan = planTableColumns(
      [undefined, undefined, undefined],
      fields.slice(0, 2),
      options,
    )
    const result = applyTableColumns(pending, 120, plan)
    if (!result) {
      throw new Error('Unexpected merge conflict')
    }
    expect(resolveColumnWidthsMm(result, 120)).toEqual([60, 60])
    result.headerRows = [['Dynamic', 'Header']]
    result.background = '#000000'
    const restored = restoreStaticBody(JSON.parse(JSON.stringify(result)))
    expect(restored.columns).toEqual(table.columns)
    expect(restored.rows).toEqual(table.rows)
    expect(restored.cellOverrides).toEqual(table.cellOverrides)
    expect(restored.merges).toEqual(table.merges)
    expect(restored.background).toBe('#000000')
    expect(restored.headerRows).toBeUndefined()
    expect(restored.staticBody).toBeUndefined()
  })

  it('blocks a sync that would split an active merged header', () => {
    const table = createProps()
    table.headerMerges = [{ col: 0, colspan: 2, row: 0, rowspan: 1 }]
    const plan = planTableColumns(['name', 'old', 'code'], fields, options)
    expect(applyTableColumns(table, 120, plan)).toBeNull()
  })
})

describe('batch width operations', () => {
  it('renders the physical column width instead of stretching fixed columns to the frame', () => {
    const table = createProps()
    table.columns = [{ title: 'Fixed', width: 40, widthMode: 'fixed' }]
    const html = renderTableHtml(
      table,
      { elementHeightMm: 40, elementWidthMm: 120 },
      4,
    )
    expect(html).toContain('width: 160.000px')
  })

  it('clamps a shared delta and keeps unselected percentage widths stable', () => {
    const table = createProps()
    table.columns[0].minWidthMm = 28
    table.columns[1].widthMode = 'percent'
    table.columns[1].width = 25
    const resized = resizeTableColumns(table.columns, [30, 30, 60], [0, 2], -20)
    expect(resolveColumnWidthsMm({ ...table, columns: resized }, 116)).toEqual([
      28, 30, 58,
    ])
    expect(
      equalizeTableColumns(table.columns, [30, 30, 60], [0, 2], 10),
    ).toBeNull()
    expect(
      equalizeTableColumns(table.columns, [30, 30, 60], [0, 2])?.map(
        (col) => col.width,
      ),
    ).toEqual([45, 30, 45])
  })

  it('distributes remaining space around limits and rejects impossible targets', () => {
    const { columns } = createProps()
    columns[0].maxWidthMm = 20
    const result = fitTableColumns(columns, [20, 20, 30], 120)
    expect(result?.map((col) => Math.round(col.width))).toEqual([20, 40, 60])
    expect(fitTableColumns(columns, [20, 20, 30], 0.1)).toBeNull()
  })
})
