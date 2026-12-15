import { describe, expect, it, vi } from 'vitest'

import type { PdfElementContext } from '../../core/element-registry'
import type { TableProps } from '../table/table-style'

import { tableElement } from '../definitions/table-element'
import { buildTableLayout, splitTableChunks } from '../table/table-layout'
import { renderTableHtml } from '../table/table-render'

const size = { elementHeightMm: 100, elementWidthMm: 120 }

function fixture(): TableProps {
  const props = tableElement.createProps() as unknown as TableProps
  props.columns[0].display = { heightMm: 20, type: 'image' }
  props.columns[1].display = { heightMm: 16, type: 'qrcode' }
  props.columns[1].format = { type: 'upper' }
  props.nullText = 'N/A'
  props.rows = [
    ['a.png?name="sample"', '00abc', 'text'],
    ['', '', 'next'],
  ]
  return props
}

describe('table media', () => {
  it('keeps media values out of text formatting and includes their size in pagination', () => {
    const props = fixture()
    const grid = buildTableLayout(props, size)
    expect(grid.rows[1].cells[1]).toMatchObject({
      media: { value: '00abc' },
      text: '',
    })
    expect(grid.rows[1].heightMm).toBeGreaterThan(20)
    expect(grid.rows[0].cells.every((cell) => !cell.media)).toBe(true)
    const html = renderTableHtml(props, size)
    expect(html).toContain('src="a.png?name=&quot;sample&quot;"')
    expect(html.match(/<svg /g)).toHaveLength(1)
    expect(html.match(/<img /g)).toHaveLength(1)
    expect(html).not.toContain('N/A')
    expect(
      splitTableChunks(props, 42, 42)?.map((chunk) => chunk.rows.length),
    ).toEqual([1, 1])
  })

  it('rejects a code that fits the cell but violates its physical module minimum', () => {
    const props = fixture()
    props.columns[1].display = { heightMm: 8, minModuleMm: 0.5, type: 'qrcode' }
    const onWarning = vi.fn()
    expect(renderTableHtml(props, { ...size, onWarning })).not.toContain('<svg')
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('0.5 mm'))
  })

  it('warns about short bars without dropping the code unless the cell minimum is violated', () => {
    const props = fixture()
    const display = {
      format: 'EAN13',
      heightMm: 8,
      minModuleMm: 0.25,
      type: 'barcode',
    } as const
    props.columns = [{ display, title: 'SKU', width: 1 }]
    props.rows = [['5901234123457']]
    const onWarning = vi.fn()
    const options = { ...size, elementWidthMm: 40, onWarning }
    expect(renderTableHtml(props, options)).toContain('<svg')
    expect(onWarning).toHaveBeenCalledWith(
      expect.stringMatching(/body:0:0.*18\.28 mm/),
    )
    props.columns[0].display = { ...display, minModuleMm: 0.5 }
    expect(renderTableHtml(props, options)).not.toContain('<svg')
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('0.5 mm'))
  })

  it('keeps overflow messages and row numbers textual', () => {
    const props = fixture()
    props.heightFill = { bodyRow: 1, message: true, minHeightMm: 1 }
    props.rows[1][0] = 'See detail'
    props.columns[1].rowNumber = true
    const grid = buildTableLayout(props, size)
    expect(grid.rows[2].cells[0].text).toBe('See detail')
    expect(grid.rows[1].cells[1].media).toBeUndefined()
  })

  it('measures the fitted image frame, including a horizontal merge, before paginating', () => {
    const props = fixture()
    props.columns = [
      {
        display: { heightMm: 30, type: 'image', widthMm: 60 },
        title: 'Photo',
        width: 1,
      },
      { title: '', width: 1 },
    ]
    props.rows = [['photo', '']]
    props.headerVisible = false
    const options = { ...size, elementWidthMm: 48 }
    const row = buildTableLayout(props, options).rows[0]
    expect(row.heightMm).toBeGreaterThan(12)
    expect(row.heightMm).toBeLessThan(16)
    props.merges = [{ col: 0, colspan: 2, row: 0, rowspan: 1 }]
    expect(buildTableLayout(props, options).rows[0].heightMm).toBeGreaterThan(
      24,
    )
  })

  it('fits media to the horizontal insets before adding top and bottom padding', () => {
    const props = fixture()
    props.headerVisible = false
    props.columns = [
      {
        display: { heightMm: 30, type: 'image', widthMm: 60 },
        title: 'Photo',
        width: 1,
      },
    ]
    props.rows = [['photo']]
    const options = { ...size, elementWidthMm: 40 }
    props.padding = 0
    const baseline = buildTableLayout(props, options).rows[0].heightMm
    props.padding = [1, 2, 3, 8]
    // 图片宽高比为 2:1，净宽减少 10 mm，高度减少 5 mm，再计入上下 4 mm。
    expect(buildTableLayout(props, options).rows[0].heightMm).toBeCloseTo(
      baseline - 1,
    )
  })

  it('moves intact media off a short first page and scales only a genuinely oversized row', () => {
    const props = fixture()
    props.columns = [
      { display: { heightMm: 25, type: 'image' }, title: 'Photo', width: 1 },
    ]
    props.rows = [['photo']]
    const chunks = splitTableChunks(props, 10, 50)
    expect(chunks?.map((chunk) => chunk.rows.length)).toEqual([0, 1])
    expect(chunks?.[1].mediaRowLimitMm).toBeUndefined()
    props.columns[0].display = { heightMm: 500, type: 'image' }
    props.summary.enabled = true
    const afterShortPage = splitTableChunks(props, 10, 50)
    expect(afterShortPage?.map((chunk) => chunk.rows.length)).toEqual([0, 1])
    expect(afterShortPage?.[1].mediaRowLimitMm).toBeGreaterThan(10)
    const recovered = splitTableChunks(props, 50, 50)
    expect(recovered).toHaveLength(1)
    expect(recovered?.[0].blankCells).toEqual([])
    expect(recovered?.[0].showSummary).toBe(true)
    expect(recovered?.[0].heightMm).toBeLessThanOrEqual(50)
    expect(recovered?.[0].mediaRowLimitMm).toBeGreaterThan(10)
  })

  it('recovers oversized media on the first page when it cannot fit intact on the continuation', () => {
    const props = fixture()
    props.columns = [
      { display: { heightMm: 500, type: 'image' }, title: 'Photo', width: 1 },
    ]
    props.rows = [['photo']]
    props.summary.enabled = true
    const chunks = splitTableChunks(props, 50, 100)
    expect(chunks).toHaveLength(1)
    expect(chunks?.[0]).toMatchObject({
      blankCells: [],
      rows: props.rows,
      showSummary: true,
    })
    expect(chunks?.[0].heightMm).toBeLessThanOrEqual(50)
    expect(chunks?.[0].mediaRowLimitMm).toBeGreaterThan(0)
  })

  it('reports invalid codes and too-narrow cells by source position in both outputs', async () => {
    const props = fixture()
    props.rowOffset = 8
    props.columns[0].display = { format: 'EAN13', type: 'barcode' }
    props.columns[1].display = { heightMm: 65, minModuleMm: 2, type: 'qrcode' }
    const onWarning = vi.fn()
    const html = renderTableHtml(props, { ...size, onWarning })
    expect(html).toContain('text</td>')
    expect(html).not.toContain('<svg')
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('body:8:0'))
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('body:8:1'))
    onWarning.mockClear()
    const text = vi.fn()
    await tableElement.toPdf({
      draw: { line: vi.fn(), rect: vi.fn(), text },
      node: { height: 100, width: 120, x: 0, y: 0 },
      onWarning,
      props,
    } as unknown as PdfElementContext)
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('body:8:0'))
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining('body:8:1'))
    expect(text).toHaveBeenCalledWith(expect.objectContaining({ text: 'text' }))
  })
})
