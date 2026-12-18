import { describe, expect, it, vi } from 'vitest'

import type { PdfElementContext } from '../../core/element-registry'
import type { ElementNode } from '../../core/types'
import type { TableProps } from '../table/table-style'

import { ptToMm, ptToPx, PX_PER_MM } from '../../core/units'
import { tableElement } from '../definitions/table-element'
import {
  resolveTableCellStyle,
  resolveTableHeaderStyle,
} from '../table/table-cell-style'
import {
  buildTableLayout,
  resolveCellText,
  resolveColumnWidthsMm,
  resolveSummaryValues,
  splitTableChunks,
} from '../table/table-layout'
import {
  createTablePreviewProps,
  measureTablePreview,
  resolveTablePreviewCapacity,
} from '../table/table-preview'
import { renderTableHtml } from '../table/table-render'
import {
  normalizeTableProps,
  resolveRowHeightMm,
  resolveTableBorderHeightMm,
  resolveTableNaturalHeightMm,
  TABLE_LINE_HEIGHT,
} from '../table/table-style'

function createProps(): TableProps {
  return tableElement.createProps() as unknown as TableProps
}

describe('table summary', () => {
  it('rounds the total using each column setting and keeps its display format', () => {
    const props = createProps()
    props.columns[0].format = { digits: 0, type: 'currency' }
    props.columns[1].format = { type: 'thousand' }
    props.summary.columns = {
      '0': { precision: { digits: 2 }, type: 'sum' },
      '1': { precision: { digits: 2, rounding: 1 }, type: 'sum' },
      '2': { precision: { digits: 0, rounding: 0 }, type: 'sum' },
    }
    expect(
      resolveSummaryValues(props, [
        ['1000.004', '-1000.004', '-1.01'],
        ['0.001', '-0.005', '0'],
      ]),
    ).toEqual(['¥1,000.01', '-1,000.00', '-2'])
  })

  it('uses the column currency format for body cells and automatic totals', () => {
    const props = createProps()
    const column = props.columns[0]
    column.format = { digits: 2, type: 'currency' }
    props.summary.columns = { '0': { type: 'sum' } }

    expect(resolveCellText('1234.5', column, props)).toBe('¥1,234.50')
    expect(resolveSummaryValues(props, [['1234.5']])[0]).toBe('¥1,234.50')
  })

  it('shares column display options with automatic totals and only overrides precision when requested', () => {
    const props = createProps()
    const column = props.columns[0]
    column.format = {
      maxFractionDigits: 4,
      minFractionDigits: 2,
      type: 'percentage',
      useGrouping: true,
    }
    const rows = [['12.345'], ['0.0000045']]
    props.summary.columns = { '0': { type: 'sum' } }

    expect(resolveCellText(rows[0][0], column, props)).toBe('1,234.50%')
    expect(resolveSummaryValues(props, rows)[0]).toBe('1,234.5005%')

    props.summary.columns['0'].precision = { digits: 4, rounding: 1 }
    expect(resolveSummaryValues(props, rows)[0]).toBe('1,234.5004%')
  })

  it('keeps the column precision independent of the explicit summary limit', () => {
    const props = createProps()
    const column = props.columns[0]
    column.format = { digits: 20, type: 'number' }
    props.summary.columns = { '0': { type: 'sum' } }

    expect(resolveCellText(0.5, column, props)).toBe('0.50000000000000000000')
    expect(resolveSummaryValues(props, [['0.5']])[0]).toBe(
      '0.50000000000000000000',
    )
  })

  it('keeps large fixed-precision totals in scientific notation', () => {
    const props = createProps()
    props.summary.columns = { '0': { precision: { digits: 2 }, type: 'sum' } }

    expect(resolveSummaryValues(props, [['1e309']])[0]).toBe('1e+309')
  })

  it('normalizes imported precision settings for sum columns only', () => {
    const props = normalizeTableProps({
      ...createProps(),
      summary: {
        columns: {
          '0': { precision: { digits: 8, rounding: 9 }, type: 'sum' },
          '1': { precision: { digits: 9, rounding: 1 }, type: 'sum' },
          '2': { precision: { digits: 0, rounding: 0 }, type: 'text' },
        },
      },
    }) as unknown as TableProps
    expect(props.summary.columns['0'].precision).toEqual({
      digits: 8,
      rounding: 4,
    })
    expect(props.summary.columns['1'].precision).toBeUndefined()
    expect(props.summary.columns['2'].precision).toBeUndefined()
  })

  it('adds decimal values before rounding or applying a column format', () => {
    const props = createProps()
    props.columns[0].format = { digits: 2, type: 'currency' }
    props.columns[1].format = { digits: 2, type: 'number' }
    props.columns[2].format = { digits: 2, type: 'thousand' }
    props.summary.columns = {
      '0': { type: 'sum' },
      '1': { type: 'sum' },
      '2': { type: 'sum' },
    }
    const rows = [
      ['1,234.1', '1e100', '1,234.1'],
      ['0.2', '0.005', '0.2'],
      ['0.005', '-1e100', '0.005'],
      ['1,2', 'NaN', 'Infinity'],
      [],
    ]
    expect(resolveSummaryValues(props, rows)).toEqual([
      '¥1,234.31',
      '0.01',
      '1,234.31',
    ])
  })
})

describe('table border sizing', () => {
  it('keeps only the perimeter horizontals and header divider in three-line mode', () => {
    const props = normalizeTableProps({
      ...createProps(),
      borders: { mode: 'threeLine' },
    }) as unknown as TableProps
    const options = { elementHeightMm: 40, elementWidthMm: 120 }
    const [header, firstBody, lastBody] = buildTableLayout(props, options).rows
    expect(props.borders.mode).toBe('threeLine')
    expect(header.cells[0].edges).toEqual({
      bottom: props.borders.inner,
      left: null,
      right: null,
      top: props.borders.outer,
    })
    expect(firstBody.cells[0].edges.bottom).toBeNull()
    expect(lastBody.cells[0].edges.bottom).toEqual(props.borders.outer)
    const [firstWithoutHeader] = buildTableLayout(props, {
      ...options,
      showHeader: false,
    }).rows
    expect(firstWithoutHeader.cells[0].edges.top).toEqual(props.borders.outer)
    expect(firstWithoutHeader.cells[0].edges.bottom).toBeNull()
  })

  it('adds region and placeholder markup only to settings previews', () => {
    const props = createProps()
    props.columns[0].bind = 'item.name'
    const options = { elementHeightMm: 40, elementWidthMm: 120 }
    expect(renderTableHtml(props, options)).not.toContain('data-settings-')
    const sample = renderTableHtml(props, {
      ...options,
      settingsPreview: 'sample',
    })
    expect(sample).toContain('data-settings-empty="true"')
    expect(sample).toContain('data-settings-row="body"')
    expect(sample).toContain(props.rows[0][0])
    const wireframe = renderTableHtml(props, {
      ...options,
      settingsPreview: 'wireframe',
    })
    expect(wireframe).not.toContain(props.rows[0][0])
    expect(wireframe).toContain('item.name')
  })

  it('preserves padding groups and rejects invalid dimensions', () => {
    for (const padding of [0, [0, 1.5], [1, 2, 3, 0]]) {
      expect(normalizeTableProps({ padding }).padding).toEqual(padding)
    }
    for (const padding of [
      [1],
      [1, 2, 3],
      [0, -1],
      [0, Infinity],
      Array(2),
      '2',
    ]) {
      expect(normalizeTableProps({ padding }).padding).toBe(1.5)
    }
  })

  it('drops malformed padding at each override level without mutating other styles', () => {
    const invalid = { bold: true, paddingMm: { top: 1 } }
    const cells = { '0:0': invalid, '1:0': { paddingMm: [0, 2] } }
    const props = normalizeTableProps({
      cellOverrides: cells,
      columns: [{ bodyStyle: invalid, headerStyle: invalid }],
      headerPaddingMm: [1],
      padding: [1, 2, 3, 4],
      staticBody: { cellOverrides: cells },
      summary: { columns: { '0': { style: invalid } }, style: invalid },
    })
    const validCells = { '0:0': { bold: true }, '1:0': { paddingMm: [0, 2] } }
    expect(props.cellOverrides).toEqual(validCells)
    expect(props.staticBody).toEqual({ cellOverrides: validCells })
    expect(props).not.toHaveProperty('headerPaddingMm')
    expect(props).not.toHaveProperty('columns.0.headerStyle.paddingMm')
    expect(props).not.toHaveProperty('columns.0.bodyStyle.paddingMm')
    expect(props).not.toHaveProperty('summary.style.paddingMm')
    expect(props).not.toHaveProperty('summary.columns.0.style.paddingMm')
    expect(normalizeTableProps(props)).toEqual(props)
    expect(invalid.paddingMm).toEqual({ top: 1 })
  })

  it('uses only effective header and summary padding when every column overrides the table', () => {
    const props = createProps()
    props.padding = [6, 2]
    props.summary.enabled = true
    const options = { elementHeightMm: 100, elementWidthMm: 120 }
    const baseline = buildTableLayout(props, options)
    for (const column of props.columns) {
      column.headerStyle = { paddingMm: [1, 2, 0, 4] }
    }
    props.summary.style = { paddingMm: [2, 3] }
    props.summary.columns['0'] = {
      style: { paddingMm: [3, 2, 2, 1] },
      type: 'none',
    }
    const layout = buildTableLayout(props, options)
    expect(layout.rows[0].heightMm).toBeCloseTo(baseline.rows[0].heightMm - 11)
    expect(layout.rows.at(-1)?.heightMm).toBeCloseTo(
      (baseline.rows.at(-1)?.heightMm ?? 0) - 7,
    )
  })

  it('uses vertical padding for height and passes all four sides to HTML and PDF', async () => {
    const props = createProps()
    const options = { elementHeightMm: 60, elementWidthMm: 120 }
    props.summary.enabled = true
    props.padding = [2, 7]
    const pairedHeight = resolveTableNaturalHeightMm(props, props.rows.length)
    expect(renderTableHtml(props, options, 2)).toContain('padding: 4px 14px')
    props.padding = [1, 2, 5, 4]
    expect(resolveTableNaturalHeightMm(props, props.rows.length)).toBeCloseTo(
      pairedHeight + 8,
    )
    props.headerPaddingMm = 0
    props.columns[0].bodyStyle = { paddingMm: [2, 3] }
    props.cellOverrides = { '0:0': { paddingMm: 0 } }
    expect(renderTableHtml(props, options, 2)).toContain(
      'padding: 2px 4px 10px 8px',
    )
    const text = vi.fn()
    await tableElement.toPdf({
      draw: { line: vi.fn(), rect: vi.fn(), text },
      node: { height: 60, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    const drawnPadding = (value: string) =>
      text.mock.calls.find(([cell]) => cell.text === value)?.[0].paddingMm
    expect(drawnPadding(props.columns[0].title)).toBe(0)
    expect(drawnPadding(props.rows[0][0])).toBe(0)
    expect(drawnPadding(props.rows[1][0])).toEqual([2, 3])
    expect(drawnPadding(props.rows[0][1])).toEqual([1, 2, 5, 4])
  })

  it('resolves every column header override across layout and HTML without changing body styles', async () => {
    const props = createProps()
    props.headerBold = true
    props.headerWrap = true
    props.headerPaddingMm = 2
    props.wrapMode = 'character'
    const headerStyle = {
      align: 'right' as const,
      background: '#aabbcc',
      bold: false,
      color: '#123456',
      fontFamily: 'Arial',
      fontSize: 22,
      paddingMm: 0,
      vAlign: 'bottom' as const,
      wrap: false,
    }
    props.columns[0].headerStyle = headerStyle
    const options = { elementHeightMm: 40, elementWidthMm: 120 }
    const layout = buildTableLayout(props, options)
    const header = layout.rows[0].cells[0]
    const { fontSize, ...expectedStyle } = headerStyle
    expect(resolveTableCellStyle(props, header)).toEqual({
      ...expectedStyle,
      fontSizePt: fontSize,
    })
    expect(resolveTableHeaderStyle(props, props.columns[1])).toMatchObject({
      bold: true,
      paddingMm: 2,
      wrap: true,
    })
    expect(resolveTableCellStyle(props, layout.rows[1].cells[0])).toMatchObject(
      {
        fontFamily: props.fontFamily,
        fontSizePt: props.fontSize,
      },
    )
    const html = renderTableHtml(props, options)
    expect(html).toContain('#aabbcc')
    expect(html).toContain('line-break: anywhere')
    expect(html).toContain(`font-size: ${ptToPx(22)}px`)
    const text = vi.fn()
    await tableElement.toPdf({
      draw: { line: vi.fn(), rect: vi.fn(), text },
      node: { height: 40, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    expect(text.mock.calls[0][0]).toMatchObject({
      color: '#123456',
      fontFamily: 'Arial',
      fontSizePt: 22,
      fontWeight: '400',
      singleLine: true,
    })
    expect(text).toHaveBeenCalledWith(
      expect.objectContaining({ singleLine: false, wrapMode: 'character' }),
    )
    props.columns[0].headerStyle = undefined
    expect(resolveTableHeaderStyle(props, props.columns[0])).toMatchObject({
      bold: true,
      fontSize: props.fontSize,
      wrap: true,
    })
  })

  it('uses independent column borders in layout, HTML and PDF', async () => {
    const props = createProps()
    const line = { color: '#aa1234', style: 'dashed' as const, width: 0.8 }
    props.columns[0].bodyStyle = {
      borders: { inner: line, mode: 'all', outer: line },
    }
    const options = { elementHeightMm: 40, elementWidthMm: 120 }
    const layout = buildTableLayout(props, options)
    expect(layout.rows[0].cells[0].edges.left).toEqual(props.borders.outer)
    expect(layout.rows[1].cells[0].edges.right).toEqual(line)
    expect(layout.rows[1].cells[1].edges.left).toEqual(line)
    expect(layout.rows[1].cells[2].edges.left).toEqual(props.borders.inner)
    expect(renderTableHtml(props, options)).toMatch(
      /border-left: [^;]+dashed #aa1234/,
    )
    const drawLine = vi.fn()
    await tableElement.toPdf({
      draw: { line: drawLine, rect: vi.fn(), text: vi.fn() },
      node: { height: 40, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    expect(
      drawLine.mock.calls.some((args) => args[4]?.color === line.color),
    ).toBe(true)
  })

  it('fits independent body fonts in DOM-free layout without styling the summary', () => {
    const props = createProps()
    props.columns[0].bodyStyle = { fontSize: 32, paddingMm: 5 }
    props.summary.enabled = true
    const layout = buildTableLayout(props, {
      elementHeightMm: 80,
      elementWidthMm: 120,
    })
    const body = layout.rows.find((row) => row.kind === 'body')
    const summary = layout.rows.find((row) => row.kind === 'summary')
    if (!body || !summary) {
      throw new Error('Missing body or summary row')
    }
    expect(body.heightMm).toBeGreaterThanOrEqual(
      ptToMm(32) * TABLE_LINE_HEIGHT + 10,
    )
    expect(summary.heightMm).toBeLessThan(body.heightMm)
    expect(resolveTableCellStyle(props, summary.cells[0]).fontSizePt).toBe(
      props.fontSize,
    )
  })

  it('ignores legacy column body fields when bodyStyle is absent', () => {
    const props = createProps()
    props.bodyAlign = 'right'
    props.columns[0].align = 'center'
    props.columns[0].background = '#ff0000'
    props.columns[0].fontSize = 20
    props.columns[0].wrap = false
    const layout = buildTableLayout(props, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(resolveTableCellStyle(props, layout.rows[1].cells[0])).toMatchObject(
      {
        align: 'right',
        background: '',
        fontSizePt: props.fontSize,
        wrap: true,
      },
    )
  })

  it('applies unified body alignment and text settings to data cells', () => {
    const props = createProps()
    props.bodyAlign = 'right'
    props.bodyVAlign = 'bottom'
    props.bodyBold = true
    props.bodyWrap = false
    const layout = buildTableLayout(props, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(resolveTableCellStyle(props, layout.rows[1].cells[0])).toMatchObject(
      {
        align: 'right',
        bold: true,
        vAlign: 'bottom',
        wrap: false,
      },
    )
  })
  it.each([
    [undefined, 'weight'],
    ['invalid', 'weight'],
    ['weight', 'weight'],
    ['percent', 'percent'],
    ['fixed', 'fixed'],
  ])(
    'normalizes column mode %s to %s without changing its width',
    (widthMode, expected) => {
      const raw = { columns: [{ title: 'A', width: 3.4, widthMode }] }
      const normalized = normalizeTableProps(raw)
      expect(normalized.columns).toMatchObject([
        { width: 3.4, widthMode: expected },
      ])
      expect(normalizeTableProps(normalized)).toEqual(normalized)
      expect(raw.columns[0].widthMode).toBe(widthMode)
    },
  )

  it('keeps fixed column widths independent of the table box', () => {
    const props = createProps()
    props.columns = [
      { align: 'left', title: 'A', width: 3.4, widthMode: 'fixed' },
      { align: 'left', title: 'B', width: 1, widthMode: 'fixed' },
      { align: 'left', title: 'C', width: 0.6, widthMode: 'fixed' },
    ]
    const widths = resolveColumnWidthsMm(props, 190)
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(5)
    expect(widths[0]).toBeCloseTo(3.4)
  })
  it.each([
    [undefined, undefined, '#eeeeee'],
    ['#00ff00', undefined, '#00ff00'],
    ['#00ff00', '#ff0000', '#ff0000'],
    ['#00ff00', 'transparent', undefined],
  ])(
    'shares background precedence across HTML and PDF',
    async (columnBackground, cellBackground, expected) => {
      const props = createProps()
      props.background = 'transparent'
      props.headerVisible = false
      props.stripe = true
      props.stripeColor = '#eeeeee'
      props.columns = [
        {
          align: 'left',
          background: columnBackground,
          bodyStyle: columnBackground
            ? { background: columnBackground }
            : undefined,
          title: 'Value',
          width: 1,
        },
      ]
      props.rows = [[''], ['']]
      props.cellOverrides = { '1:0': { background: cellBackground } }
      const html = renderTableHtml(props, {
        elementHeightMm: 30,
        elementWidthMm: 120,
      })
      const bodyCells = [...html.matchAll(/<td[^>]*style="([^"]*)"/g)]
      const background = bodyCells[1][1].match(
        /(?:^|; )background: ([^;]*)/,
      )?.[1]
      const rect = vi.fn()
      await tableElement.toPdf({
        draw: { line: vi.fn(), rect, text: vi.fn() },
        node: { height: 30, width: 120, x: 0, y: 0 },
        props,
      } as unknown as PdfElementContext)
      expect(background).toBe(expected)
      const fills = rect.mock.calls.map((call) => call[4].fill)
      if (expected) {
        expect(fills.at(-1)).toBe(expected)
      } else {
        expect(fills).toEqual(['#00ff00'])
      }
    },
  )

  it('limits the background to the actual table in HTML and PDF', async () => {
    const props = createProps()
    expect(props.background).toBe('#ffffff')
    props.background = '#ffeecc'
    props.rows = [['', '', '']]
    const options = { elementHeightMm: 60, elementWidthMm: 120 }
    const layout = buildTableLayout(props, options)
    expect(layout.heightMm).toBeLessThan(options.elementHeightMm)
    const html = renderTableHtml(props, options)
    expect(html).toContain(
      '<div style="width:100%;height:100%;overflow:hidden"><table style="background: #ffeecc;',
    )
    const rect = vi.fn()
    const context = {
      draw: { line: vi.fn(), rect, text: vi.fn() },
      node: { height: 60, width: 120, x: 10, y: 20 },
      props,
    } as unknown as PdfElementContext
    await tableElement.toPdf(context)
    expect(rect.mock.calls[0]).toEqual([
      10,
      20,
      layout.widthMm,
      layout.heightMm,
      { fill: '#ffeecc' },
    ])
    props.background = 'transparent'
    expect(
      renderTableHtml(props, { elementHeightMm: 30, elementWidthMm: 120 }),
    ).toContain('background: transparent')
    rect.mockClear()
    await tableElement.toPdf(context)
    expect(rect).toHaveBeenCalledTimes(layout.rows[0].cells.length)
    expect(rect.mock.calls.map((call) => call[4].fill)).toEqual(
      layout.rows[0].cells.map(() => props.headerBackground),
    )
  })

  it('reserves at least one CSS pixel for visible horizontal borders', () => {
    const props = createProps()
    props.padding = 1.5
    const contentHeight =
      ptToMm(props.fontSize) * TABLE_LINE_HEIGHT + props.padding * 2

    expect(resolveTableBorderHeightMm(props)).toBe(1 / PX_PER_MM)
    expect(resolveRowHeightMm(props)).toBeCloseTo(contentHeight + 1 / PX_PER_MM)
    expect(resolveTableNaturalHeightMm(props, props.rows.length)).toBeCloseTo(
      resolveRowHeightMm(props) * 3 + 1 / PX_PER_MM,
    )
  })

  it('accounts for independently configured thick horizontal borders', () => {
    const props = createProps()
    props.borders.bottom = { color: '#000000', style: 'solid', width: 2 }

    expect(resolveTableBorderHeightMm(props)).toBe(2)
    expect(resolveTableNaturalHeightMm(props, 2)).toBeCloseTo(
      resolveRowHeightMm(props) * 3 + 2,
    )
  })

  it('does not reserve space for transparent borders', () => {
    const props = createProps()
    props.borders.inner.color = 'transparent'
    props.borders.outer.color = 'transparent'

    expect(resolveTableBorderHeightMm(props)).toBe(0)
  })

  it('reserves collapsed perimeter borders in fixed-height HTML', () => {
    const props = createProps()
    props.heightMode = 'fixed'
    const html = renderTableHtml(props, {
      elementHeightMm: 30,
      elementWidthMm: 120,
    })

    expect(html).toContain('height: calc(100% - 1.000px)')
    expect(html).toContain('overflow:hidden')
  })

  it('includes border space in pagination capacity and chunk heights', () => {
    const props = createProps()
    props.rows = [['A'], ['B'], ['C'], ['D']]
    const pageHeight = resolveTableNaturalHeightMm(props, 2)
    const chunks = splitTableChunks(props, pageHeight)

    expect(chunks).toHaveLength(2)
    for (const chunk of chunks ?? []) {
      expect(chunk.rows).toHaveLength(2)
      expect(chunk.heightMm).toBeCloseTo(pageHeight, 3)
    }
  })
})

describe('table static preview', () => {
  it('calculates whole blank rows within height and fixed row limit', () => {
    const props = createProps()
    props.summary.enabled = true
    props.pagination.fixedRows = true
    props.pagination.rowsPerPage = 4
    const metrics = measureTablePreview(createTablePreviewProps(props), 120)
    const threeRows = metrics.baseHeightMm + metrics.rowHeightMm * 2
    expect(resolveTablePreviewCapacity(metrics, 0, 4)).toBe(1)
    expect(resolveTablePreviewCapacity(metrics, threeRows - 0.01, 4)).toBe(2)
    expect(resolveTablePreviewCapacity(metrics, threeRows + 0.001, 4)).toBe(3)
    expect(resolveTablePreviewCapacity(metrics, threeRows + 100, 4)).toBe(4)
    props.pagination.crossPage = true
    props.pagination.fillEmptyRows = true
    props.rows = []
    const chunks = splitTableChunks(
      props,
      threeRows + 0.01,
      undefined,
      undefined,
      120,
    )
    expect(chunks?.[0].rows).toHaveLength(3)
  })

  it('keeps static data cell overrides and merges off added capacity rows', () => {
    const props = createProps()
    props.cellOverrides = {
      '0:0': { color: '#123456' },
      '1:2': { fontSize: 72 },
    }
    props.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 2 }]
    const preview = createTablePreviewProps(props)
    const blankRow = preview.rows[0]
    preview.rows.push(blankRow)
    const options = { elementHeightMm: 40, elementWidthMm: 120 }
    const layout = buildTableLayout(preview, options)
    const body = layout.rows.filter((row) => row.kind === 'body')
    expect(body[0].cells[0]).toMatchObject({
      colSpan: 2,
      override: { color: '#123456' },
      rowSpan: 1,
    })
    expect(body[1].cells).toHaveLength(props.columns.length)
    expect(body[1].cells[2].override).toBeUndefined()
  })

  it('keeps styles and static labels while removing data, placeholders and cached totals', () => {
    const props = createProps()
    props.columns[0].title = '名称 {{ data.name }}'
    props.columns[0].nullText = 'Column placeholder'
    props.nullText = 'Table placeholder'
    props.rows = [['Default data', '99']]
    props.headerRows = [
      ['分组 {{ data.group }}', '', ''],
      ['名称', '数量', '备注'],
    ]
    props.summary.enabled = true
    props.summary.columns = {
      0: { text: '合计 {{ data.total }}', type: 'text' },
      1: { type: 'sum' },
    }
    props.summary.values = ['Cached label', '999']
    props.heightFill = { bodyRow: 0, minHeightMm: 300 }
    const original = JSON.stringify(props)
    const preview = createTablePreviewProps(props)
    const layout = buildTableLayout(preview, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(layout.rows.map((row) => row.kind)).toEqual([
      'header',
      'header',
      'body',
      'summary',
    ])
    expect(layout.rows[0].cells[0].text).toBe('分组 ')
    expect(layout.rows[2].cells.map((cell) => cell.text)).toEqual(['', '', ''])
    expect(layout.rows[3].cells.map((cell) => cell.text)).toEqual([
      '合计 ',
      '',
      '',
    ])
    expect(preview.headerBackground).toBe(props.headerBackground)
    expect(preview.heightFill).toBeUndefined()
    expect(JSON.stringify(props)).toBe(original)
  })
})

describe('table binding measurement', () => {
  it('does not measure unresolved variable names as wrapped design text', () => {
    const props = createProps()
    props.columns = [
      { ...props.columns[0], title: '{{ loooooooooong_name }}', width: 1 },
    ]
    props.rows = [['{{ loooooooooong_name }}']]
    const node: ElementNode = {
      height: 1,
      id: 'table-binding',
      locked: false,
      name: 'Table',
      opacity: 1,
      props: { ...props },
      rotation: 0,
      type: 'table',
      visible: true,
      width: 15,
      x: 0,
      y: 0,
    }
    const measured = tableElement.measureSize?.({
      mode: 'design',
      node,
      props: node.props,
    })
    const staticProps = {
      ...props,
      columns: [{ ...props.columns[0], title: '' }],
      rows: [['']],
    }
    const staticMeasured = tableElement.measureSize?.({
      mode: 'design',
      node,
      props: staticProps as unknown as Record<string, unknown>,
    })
    expect(measured?.height).toBeCloseTo(staticMeasured?.height ?? 0, 3)
  })
})

describe('table design and output sizing', () => {
  it('uses the filled body height for PDF cell borders and text without enlarging the summary', async () => {
    const props = createProps()
    props.rows = [['See detail list', '']]
    props.summary.enabled = true
    props.heightFill = { bodyRow: 0, minHeightMm: 80 }
    const naturalRowHeight = resolveRowHeightMm(props)
    const text = vi.fn()
    const line = vi.fn()
    await tableElement.toPdf({
      draw: { line, rect: vi.fn(), text },
      node: { height: 80, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    const message = text.mock.calls.find(
      ([cell]) => cell.text === 'See detail list',
    )?.[0]
    expect(message.height).toBeGreaterThan(naturalRowHeight * 5)
    const summary = text.mock.calls.find(([cell]) => cell.text === '合计')?.[0]
    expect(summary.height).toBeCloseTo(naturalRowHeight, 3)
    expect(summary.y).toBeCloseTo(message.y + message.height, 3)
    expect(
      Math.max(...line.mock.calls.map((call) => Math.max(call[1], call[3]))),
    ).toBeCloseTo(80 - resolveTableBorderHeightMm(props), 3)
  })

  it.each([
    { bodyRows: 100, dynamic: false, headerVisible: true },
    { bodyRows: 100, dynamic: false, headerVisible: false },
    { bodyRows: 1, dynamic: true, headerVisible: true },
    { bodyRows: 1, dynamic: true, headerVisible: false },
  ])(
    'measures $bodyRows body rows at minimum with dynamic=$dynamic and header=$headerVisible',
    ({ bodyRows, dynamic, headerVisible }) => {
      const props = createProps()
      props.headerVisible = headerVisible
      props.summary.enabled = true
      props.rows = Array.from({ length: 100 }, () => ['Item'])
      const node: ElementNode = {
        bindings: dynamic ? { rows: 'items' } : undefined,
        height: 30,
        id: 'table',
        locked: false,
        name: 'Table',
        opacity: 1,
        props: { ...props },
        rotation: 0,
        type: 'table',
        visible: true,
        width: 120,
        x: 0,
        y: 0,
      }
      const minimum = tableElement.getMinSize?.({ node, props: node.props })
      expect(minimum?.height).toBeCloseTo(
        resolveTableNaturalHeightMm(props, bodyRows),
        3,
      )
      for (const mode of ['design', 'preview'] as const) {
        const measured = tableElement.measureSize?.({
          mode,
          node: { ...node, height: 0 },
          props: node.props,
        })
        expect(measured?.height).toBe(minimum?.height)
      }
      const design = tableElement.measureSize?.({
        mode: 'design',
        node,
        props: node.props,
      })
      const output = tableElement.measureSize?.({
        mode: 'render',
        node,
        props: node.props,
      })
      expect(design?.height).toBe(Math.max(30, minimum?.height ?? 0))
      expect(output?.height).toBeCloseTo(
        resolveTableNaturalHeightMm(props, 100),
        3,
      )
    },
  )
})

describe('table column wrap switch', () => {
  it('preserves manual header line breaks in HTML when wrapping is enabled', () => {
    const props = createProps()
    props.columns[0].title = '名称\n规格'
    props.columns[1].title = '数量\n单位'
    props.columns[1].headerStyle = { wrap: false }
    const html = renderTableHtml(props, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(html).toMatch(/<th[^>]*white-space: pre-wrap[^>]*>名称\n规格<\/th>/)
    expect(html).toMatch(/<th[^>]*white-space: nowrap[^>]*>数量\n单位<\/th>/)
  })

  it('renders non-wrapping columns as single-line ellipsis in HTML and PDF', async () => {
    const props = createProps()
    props.columns = props.columns.map((column, index) => {
      return {
        ...column,
        bodyStyle: { wrap: index !== 0 },
      }
    })
    props.rows = [['Long text '.repeat(40), 'Long text '.repeat(40)]]
    const html = renderTableHtml(props, {
      elementHeightMm: 40,
      elementWidthMm: 120,
    })
    expect(html).toContain('white-space: nowrap')
    expect(html).toContain('text-overflow: ellipsis')

    const text = vi.fn()
    await tableElement.toPdf({
      draw: { line: vi.fn(), rect: vi.fn(), text },
      node: { height: 40, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    const cells = text.mock.calls
      .map(([cell]) => cell)
      .filter((cell) => cell.text.startsWith('Long text'))
    expect(cells.map((cell) => cell.singleLine)).toEqual([true, false])
  })
})

describe('table region styles', () => {
  it('inherits only alignment from each body column unless a summary cell overrides it', () => {
    const props = createProps()
    props.bodyAlign = 'center'
    props.bodyVAlign = 'top'
    props.columns[0].bodyStyle = {
      align: 'right',
      color: '#abcdef',
      vAlign: 'bottom',
    }
    props.summary.enabled = true
    const importedStyle = { align: 'left', bold: true, vAlign: 'middle' }
    props.summary.style = importedStyle
    const normalized = tableElement.normalizeProps?.({ ...props })
    expect(normalized?.summary).toHaveProperty('style', { bold: true })
    expect(importedStyle.align).toBe('left')
    props.summary.columns['2'] = { style: { align: 'left' }, type: 'sum' }
    const layout = buildTableLayout(props, {
      elementHeightMm: 80,
      elementWidthMm: 120,
    })
    const cells = layout.rows.find((row) => row.kind === 'summary')?.cells
    expect(
      cells?.map((cell) => resolveTableCellStyle(props, cell)),
    ).toMatchObject([
      { align: 'right', bold: true, color: props.color, vAlign: 'bottom' },
      { align: 'center', vAlign: 'top' },
      { align: 'left', vAlign: 'top' },
    ])
  })

  it('preserves independent region borders and per summary cell styles through normalization', async () => {
    const border = { color: '#1256ab', style: 'dashed' as const, width: 0.7 }
    const raw = createProps()
    raw.headerBorders = { inner: border, mode: 'all', outer: border }
    raw.summary = {
      ...raw.summary,
      borders: { inner: border, mode: 'all', outer: border },
      columns: {
        '0': {
          style: { align: 'right', color: '#00ff00', fontSize: 22 },
          text: 'Total',
          type: 'text',
        },
      },
      enabled: true,
      style: { color: '#ff0000', fontSize: 18, paddingMm: 4 },
    }
    const props = tableElement.normalizeProps?.(
      raw as unknown as Record<string, unknown>,
    ) as unknown as TableProps
    const options = { elementHeightMm: 100, elementWidthMm: 120 }
    const layout = buildTableLayout(props, options)
    const summary = layout.rows.find((row) => row.kind === 'summary')
    if (!summary) {
      throw new Error('Missing summary row')
    }
    expect(layout.rows[0].cells[0].edges.top).toEqual(border)
    expect(summary.cells[0].edges.bottom).toEqual(border)
    expect(summary.heightMm).toBeGreaterThan(resolveRowHeightMm(props))
    const html = renderTableHtml(props, options)
    expect(html).toContain('#00ff00')
    expect(html).toContain('text-align: right')
    const text = vi.fn()
    await tableElement.toPdf({
      draw: { line: vi.fn(), rect: vi.fn(), text },
      node: { height: 100, width: 120, x: 0, y: 0 },
      props,
    } as unknown as PdfElementContext)
    expect(JSON.stringify(text.mock.calls)).toContain('#00ff00')
  })
})
