import { describe, expect, it } from 'vitest'

import type { BarcodeOptions } from '../render/barcode'

import { barcodeBars, layoutBarcode, renderBarcodeSvg } from '../render/barcode'
import { PX_PER_MM } from '../units'

const options: BarcodeOptions = {
  background: 'transparent',
  displayValue: true,
  fontSize: 9,
  format: 'EAN13',
  lineColor: '#111111',
  margin: 0.5,
}

function label(
  width = 40,
  height = 25,
  overrides: Partial<BarcodeOptions> = {},
  value = '5901234123457',
) {
  const layout = layoutBarcode(
    value,
    { ...options, ...overrides },
    { height, width },
  )
  if (!layout) {
    throw new Error('Invalid barcode fixture')
  }
  return layout
}

describe('physical barcode layout', () => {
  it('keeps EAN13 horizontal geometry independent of height, text and font size', () => {
    const normal = label()
    expect(normal.moduleMm).toBeCloseTo(40 / 113, 8)
    expect(normal.warnings).toEqual([])
    expect(normal.labels.map(({ text }) => text)).toEqual([
      '5',
      '901234',
      '123457',
    ])
    expect(normal.segments[0].height).toBeGreaterThan(normal.segments[1].height)
    const shape = (layout: typeof normal) =>
      barcodeBars(layout).map(({ width, x }) => [x, width])
    for (const variant of [
      label(40, 8),
      label(40, 15, { fontSize: 40 }),
      label(40, 8, { displayValue: false }),
    ]) {
      expect(shape(variant)).toEqual(shape(normal))
      expect(variant.warnings).toHaveLength(1)
      expect(variant.warnings[0]).toContain('18.28 mm')
    }
    expect(label(40, 8, { displayValue: false }).labels).toEqual([])
  })

  it.each([
    ['EAN13', '590123412345', 11, 7, 95],
    ['EAN8', '1234567', 7, 7, 67],
    ['UPC', '12345678901', 9, 9, 95],
  ] as const)(
    'reserves %s quiet zones once, including when the encoder adds a check digit',
    (format, value, left, right, count) => {
      const layout = label(40, 25, { format }, value)
      const bars = barcodeBars(layout)
      const last = bars[bars.length - 1]
      expect(layout.moduleMm).toBeCloseTo(40 / (left + right + count), 8)
      expect(bars[0].x).toBeCloseTo(left * layout.moduleMm, 8)
      expect(40 - last.x - last.width).toBeCloseTo(right * layout.moduleMm, 8)
      expect(layout.labels.map(({ text }) => text).join('')).toHaveLength(
        value.length + 1,
      )
      expect(barcodeBars(layout, PX_PER_MM)).toHaveLength(bars.length)
    },
  )

  it('keeps explicit margins in mm and warns without suppressing narrow symbols', () => {
    const rightOnly = label(40, 25, { margin: 3 })
    expect(rightOnly.moduleMm).toBeCloseTo(37 / 106, 8)
    const both = label(40, 30, { margin: 5 })
    expect(both.moduleMm).toBeCloseTo(30 / 95, 8)
    expect(both.segments[0].x).toBe(5)
    const narrow = label(20, 10)
    expect(narrow.warnings).toHaveLength(2)
    expect(narrow.warnings[0]).toContain('0.264 mm')
    expect(narrow.warnings[0]).toContain('29.84 mm')
    expect(barcodeBars(narrow)).toHaveLength(30)
    expect(label(29.832, 25).warnings).toEqual([])
    expect(label(8, 5, { margin: 5 }).warnings.join('')).toContain('留白')
    expect(
      layoutBarcode('5901234123450', options, { height: 25, width: 40 }),
    ).toBeNull()
  })

  it.each([
    ['CODE128', 'AB123'],
    ['CODE39', 'ABC'],
    ['ITF', '123456'],
    ['ITF14', '1234567890123'],
    ['MSI', '123456'],
    ['pharmacode', '123'],
    ['codabar', '123456'],
  ])('uses a consistent unit grid for %s', (format, value) => {
    const layout = label(48, 10, { format }, value)
    const bars = barcodeBars(layout)
    expect(bars.length).toBeGreaterThan(0)
    for (const bar of bars) {
      const modules = bar.width / layout.moduleMm
      expect(modules).toBeCloseTo(Math.round(modules), 8)
      expect(bar.x + bar.width).toBeLessThan(48)
    }
  })

  it('rejects non-finite dimensions and keeps malformed font sizes from extending bars', () => {
    const value = '5901234123457'
    expect(
      layoutBarcode(value, options, { height: 10, width: Infinity }),
    ).toBeNull()
    for (const invalid of [
      { margin: NaN },
      { fontSize: Infinity },
      { format: '' },
    ]) {
      expect(
        layoutBarcode(
          value,
          { ...options, ...invalid },
          { height: 10, width: 40 },
        ),
      ).toBeNull()
    }
    const noText = label(40, 10, { fontSize: -4 })
    expect(noText.labels).toEqual([])
    expect(noText.segments.every((segment) => segment.height === 9)).toBe(true)
  })

  it('limits pixel projection to low-density screens and preserves printable geometry', () => {
    const layout = label()
    const bars = barcodeBars(layout)
    expect(barcodeBars(layout, PX_PER_MM)).not.toEqual(bars)
    expect(barcodeBars(layout, PX_PER_MM * 2)).toEqual(bars)
    expect(barcodeBars(layout, PX_PER_MM / 2)).toEqual(bars)
    expect(renderBarcodeSvg(layout, options)).toContain('--print-pixel-display')
    expect(renderBarcodeSvg(layout, options, 0)).not.toContain(
      '--print-pixel-display',
    )
  })

  it('escapes text and color attributes in the shared SVG', () => {
    const appearance = {
      ...options,
      format: 'CODE128',
      lineColor: '" onload="x',
    }
    const layout = label(40, 15, appearance, '<test>&')
    const svg = renderBarcodeSvg(layout, appearance)
    expect(svg).toContain('&lt;test&gt;&amp;')
    expect(svg).not.toContain('" onload=')
  })
})
