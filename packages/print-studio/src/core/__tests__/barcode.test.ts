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

  it.each([30, 35, 40])(
    'keeps CODE128 runs on a uniform screen grid at %i mm',
    (width) => {
      const layout = label(width, 8, { format: 'CODE128' }, '1234567890')
      const vector = barcodeBars(layout)
      const screen = barcodeBars(layout, PX_PER_MM)
      const data = layout.segments[0].data
      const left = Math.round((width * PX_PER_MM - data.length) / 2)
      const runs = Array.from(data.matchAll(/1+/g))
      expect(screen).toHaveLength(runs.length)
      for (const [index, run] of runs.entries()) {
        expect(screen[index].x * PX_PER_MM).toBeCloseTo(left + run.index, 8)
        expect(screen[index].width * PX_PER_MM).toBeCloseTo(run[0].length, 8)
      }
      expect(barcodeBars(layout, PX_PER_MM * 2)).toEqual(vector)
      expect(barcodeBars(layout, PX_PER_MM / 2)).toEqual(vector)
      expect(layout.segments[0].height).toBeCloseTo((7 * 2) / 3, 8)
      expect(layout.warnings).toEqual([])
    },
  )

  it('preserves adjacent CODE128 bar and space boundaries at a 1.5-pixel pitch', () => {
    const layout = label(48, 10, { format: 'CODE128' }, '1234567890')
    const bars = barcodeBars(layout, PX_PER_MM)
    const { data } = layout.segments[0]
    const runs = Array.from(data.matchAll(/1+/g))
    const origin = bars[0].x * PX_PER_MM
    for (const [index, run] of runs.entries()) {
      const { width, x } = bars[index]
      expect(x * PX_PER_MM - origin).toBeCloseTo(Math.floor(run.index * 1.5), 8)
      expect((x + width) * PX_PER_MM - origin).toBeCloseTo(
        Math.floor((run.index + run[0].length) * 1.5),
        8,
      )
    }
  })

  it('centers dense CODE128 symbols on the print grid without violating the cell minimum', () => {
    const value = 'SKU-12345678'
    const format = 'CODE128'
    const dense = label(30, 10, { format }, value)
    expect((dense.moduleMm * 203) / 25.4).toBeCloseTo(1.5, 8)
    expect(dense.warnings[0]).toContain('38.5 mm')
    const wider = label(40, 10, { format }, value)
    expect((wider.moduleMm * 203) / 25.4).toBeCloseTo(2, 8)
    expect(wider.warnings).toEqual([])
    for (const layout of [dense, wider]) {
      const { data, x } = layout.segments[0]
      expect(x).toBeGreaterThanOrEqual(10 * layout.moduleMm)
      expect(x * 2 + data.length * layout.moduleMm).toBeCloseTo(layout.width, 8)
      expect(layout.labels[0].x).toBeCloseTo(layout.width / 2, 8)
    }
    const cell = label(30, 10, { format, minModuleMm: 0.19 }, value)
    expect(cell.moduleMm).toBeCloseTo(30 / 154, 8)
  })

  it.each([30, 40])(
    'aligns CODE128 edges to the page grid at %i mm without consuming quiet zones',
    (width) => {
      const pageX = 7.13
      const layout = label(
        width,
        10,
        { format: 'CODE128', pageX },
        'SKU-12345678',
      )
      const bars = barcodeBars(layout)
      const last = bars[bars.length - 1]
      expect(bars[0].x).toBeGreaterThanOrEqual(10 * layout.moduleMm)
      expect(width - last.x - last.width).toBeGreaterThanOrEqual(
        10 * layout.moduleMm,
      )
      for (const bar of bars) {
        for (const edge of [bar.x, bar.x + bar.width]) {
          const dots = ((pageX + edge) * 203) / 25.4
          expect(Math.abs(dots - Math.round(dots))).toBeCloseTo(
            width === 30 ? 0.25 : 0,
            8,
          )
        }
      }
    },
  )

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
