import { describe, expect, it } from 'vitest'

import { resolveTablePreviewLayout } from '../components/fields/table-preview-layout'

describe('table structure preview layout', () => {
  it.each([
    [40, 30, 50],
    [40, 0.1, 50],
    [40, 0.000001, 50],
    [0.1, 0.1, 0.1],
  ])('distributes the available column space for %j', (...widths) => {
    const layout = resolveTablePreviewLayout(widths)
    expect(layout.minimumWidth).toBe(360)
    expect(layout.reservedWidth).toBe(240)
    expect(
      layout.columnRatios.reduce((sum, ratio) => sum + ratio, 0),
    ).toBeCloseTo(1)
    expect(layout.columnRatios.every((ratio) => ratio > 0)).toBe(true)
  })

  it('adds operation space without magnifying existing columns', () => {
    const before = resolveTablePreviewLayout([40, 30, 50])
    const after = resolveTablePreviewLayout([40, 30, 50, 0.1])
    expect(after.minimumWidth - before.minimumWidth).toBe(120)
    expect(after.reservedWidth - before.reservedWidth).toBe(80)
  })

  it('uses the same scale for layout and dragging and preserves unrelated columns', () => {
    const widths = [40, 30, 50]
    const before = resolveTablePreviewLayout(widths)
    const distributableWidth = 480
    const deltaMm = 25 / before.pixelsPerMm(720)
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
})
