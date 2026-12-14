import { describe, expect, it } from 'vitest'

import {
  resolveTablePreviewLayout,
  resolveTableResizeBands,
} from '../components/fields/table-preview-layout'

describe('table structure preview layout', () => {
  it('represents a near-zero column without an artificial minimum width', () => {
    const widths = [40, 0.1, 50]
    const layout = resolveTablePreviewLayout(widths)
    const columnPixels = layout.columnRatios.map((ratio) => ratio * 480)
    expect(columnPixels[1]).toBeLessThan(1)
    expect(columnPixels[2] / columnPixels[0]).toBeCloseTo(50 / 40)
  })

  it('sets the scrollable width from the total output width and column count', () => {
    expect(resolveTablePreviewLayout([75, 75, 75]).minimumWidth).toBe(900)
    expect(resolveTablePreviewLayout([20, 20, 20, 20]).minimumWidth).toBe(640)
    expect(resolveTablePreviewLayout([0.1, 79.9]).minimumWidth).toBe(
      resolveTablePreviewLayout([40, 40]).minimumWidth,
    )
  })

  it('uses the same scale for layout and dragging and preserves unrelated columns', () => {
    const widths = [40, 30, 50]
    const before = resolveTablePreviewLayout(widths)
    const distributableWidth = 480
    const deltaMm = 25 / before.pixelsPerMm(distributableWidth)
    const after = resolveTablePreviewLayout([40 + deltaMm, 30 - deltaMm, 50])
    expect(
      (after.columnRatios[0] - before.columnRatios[0]) * distributableWidth,
    ).toBeCloseTo(25)
    expect(
      (after.columnRatios[1] - before.columnRatios[1]) * distributableWidth,
    ).toBeCloseTo(-25)
    expect(after.columnRatios[2]).toBe(before.columnRatios[2])
    expect(after.minimumWidth).toBe(before.minimumWidth)
  })

  it('keeps the other grid columns at the same pixel widths when the outside edge moves', () => {
    const before = resolveTablePreviewLayout([40, 30, 50], 120)
    const after = resolveTablePreviewLayout([40, 30, 60], 120)
    const pixels = (layout: typeof before, index: number) =>
      layout.columnRatios[index] * layout.minimumWidth * layout.widthScale

    expect(pixels(after, 0)).toBeCloseTo(pixels(before, 0))
    expect(pixels(after, 1)).toBeCloseTo(pixels(before, 1))
    expect(pixels(after, 2) - pixels(before, 2)).toBeCloseTo(40)
  })
})

describe('table resize handle bands', () => {
  it('provides a separate band for the outer handle next to a narrow last column', () => {
    expect(resolveTableResizeBands([100], 14, true)).toEqual([undefined])
    expect(resolveTableResizeBands([100, 0.5], 14, true)).toEqual([
      { bottom: 50, top: 0 },
      { bottom: 0, top: 50 },
    ])
  })

  it('separates consecutive collapsed boundaries without affecting distant ones', () => {
    const bands = resolveTableResizeBands([100, 0.5, 0.5, 100, 100], 14)
    expect(bands).toHaveLength(4)
    expect(bands[0]?.top).toBe(0)
    expect(bands[1]?.top).toBeCloseTo(100 / 3)
    expect(bands[2]?.top).toBeCloseTo(200 / 3)
    expect(bands[3]).toBeUndefined()
  })

  it('reuses a band once the resize targets are far enough apart', () => {
    const bands = resolveTableResizeBands([100, 8, 8, 70], 14)
    expect(bands).toEqual([
      { bottom: 50, top: 0 },
      { bottom: 0, top: 50 },
      { bottom: 50, top: 0 },
    ])
  })
})
