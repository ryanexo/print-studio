import { describe, expect, it } from 'vitest'

import { resolveTablePreviewLayout } from '../components/fields/table-preview-layout'

describe('table structure preview layout', () => {
  it.each([
    [40, 30, 50],
    [40, 0.1, 50],
    [40, 0.000001, 50],
    [0.1, 0.1, 0.1],
  ])('keeps the total preview width bounded for %j', (...widths) => {
    const layout = resolveTablePreviewLayout(widths, 720)
    expect(layout.width).toBe(720)
    expect(
      layout.columnWidths.reduce((sum, width) => sum + width, 0),
    ).toBeCloseTo(720)
    expect(layout.columnWidths.every((width) => width >= 80)).toBe(true)
  })

  it('adds operation space without magnifying existing columns', () => {
    const before = resolveTablePreviewLayout([40, 30, 50], 360)
    const after = resolveTablePreviewLayout([40, 30, 50, 0.1], 360)
    expect(after.width - before.width).toBe(120)
    for (let index = 0; index < before.columnWidths.length; index++) {
      expect(
        after.columnWidths[index] - before.columnWidths[index],
      ).toBeLessThan(120)
    }
  })

  it('uses the same scale for layout and dragging and preserves unrelated columns', () => {
    const widths = [40, 30, 50]
    const before = resolveTablePreviewLayout(widths, 720)
    const deltaMm = 25 / before.pixelsPerMm
    const after = resolveTablePreviewLayout(
      [40 + deltaMm, 30 - deltaMm, 50],
      720,
    )
    expect(after.columnWidths[0] - before.columnWidths[0]).toBeCloseTo(25)
    expect(after.columnWidths[1] - before.columnWidths[1]).toBeCloseTo(-25)
    expect(after.columnWidths[2]).toBe(before.columnWidths[2])
    expect(after.width).toBe(before.width)
  })
})
