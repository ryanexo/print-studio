import { describe, expect, it } from 'vitest'

import type { AlignItem } from '../align'

import {
  computeAlignOffsets,
  computeDistributeOffsets,
  computeDistributeSpacingOffsets,
} from '../align'

function item(id: string, x: number, y: number, width: number, height: number) {
  return { box: { height, width, x, y }, id } satisfies AlignItem
}

const pageBounds = { height: 200, width: 100, x: 0, y: 0 }

describe('computeAlignOffsets', () => {
  const items = [item('a', 10, 10, 20, 10), item('b', 50, 30, 40, 20)]

  it('aligns to the selection bounds', () => {
    expect(computeAlignOffsets(items, 'left')).toEqual(new Map([['b', -40]]))
    expect(computeAlignOffsets(items, 'right')).toEqual(new Map([['a', 60]]))
    expect(computeAlignOffsets(items, 'hcenter')).toEqual(
      new Map([
        ['a', 30],
        ['b', -20],
      ]),
    )
    expect(computeAlignOffsets(items, 'top')).toEqual(new Map([['b', -20]]))
    expect(computeAlignOffsets(items, 'bottom')).toEqual(new Map([['a', 30]]))
    expect(computeAlignOffsets(items, 'vcenter')).toEqual(
      new Map([
        ['a', 15],
        ['b', -10],
      ]),
    )
  })

  it('aligns to the page, and a lone object falls back to the page', () => {
    expect(
      computeAlignOffsets(items, 'right', { pageBounds, target: 'page' }),
    ).toEqual(
      new Map([
        ['a', 70],
        ['b', 10],
      ]),
    )
    expect(computeAlignOffsets([items[0]], 'hcenter', { pageBounds })).toEqual(
      new Map([['a', 30]]),
    )
  })

  it('keeps a lone key object fixed even when page bounds are available', () => {
    expect(
      computeAlignOffsets([items[0]], 'right', {
        keyId: items[0].id,
        pageBounds,
        target: 'key',
      }),
    ).toEqual(new Map())
  })

  it('keeps the key object fixed', () => {
    const offsets = computeAlignOffsets(items, 'left', {
      keyId: 'b',
      target: 'key',
    })
    expect(offsets).toEqual(new Map([['a', 40]]))
  })
})

describe('computeDistributeOffsets', () => {
  it('distributes centers evenly while keeping the first and last objects', () => {
    const items = [
      item('a', 0, 0, 10, 10),
      item('b', 20, 0, 40, 10),
      item('c', 90, 0, 10, 10),
    ]
    // 中心：5 / 40 / 95 → 中间对象中心应在 50
    expect(computeDistributeOffsets(items, 'hcenter')).toEqual(
      new Map([['b', 10]]),
    )
  })

  it('distributes by left and right edges independent of sizes', () => {
    const items = [
      item('a', 0, 0, 10, 10),
      item('b', 20, 0, 40, 10),
      item('c', 90, 0, 10, 10),
    ]
    expect(computeDistributeOffsets(items, 'left')).toEqual(
      new Map([['b', 25]]),
    )
    // 右边缘：10 / 60 / 100 → 中间应为 55
    expect(computeDistributeOffsets(items, 'right')).toEqual(
      new Map([['b', -5]]),
    )
  })

  it('works vertically regardless of input order', () => {
    const items = [
      item('c', 0, 80, 10, 10),
      item('a', 0, 0, 10, 10),
      item('b', 0, 10, 10, 10),
    ]
    expect(computeDistributeOffsets(items, 'top')).toEqual(new Map([['b', 30]]))
  })

  it('stretches to the page edges for the page target', () => {
    const items = [
      item('a', 10, 0, 10, 10),
      item('b', 30, 0, 10, 10),
      item('c', 50, 0, 10, 10),
    ]
    const offsets = computeDistributeOffsets(items, 'left', {
      pageBounds,
      target: 'page',
    })
    // 起点 0、终点 90，中点 45
    expect(offsets).toEqual(
      new Map([
        ['a', -10],
        ['b', 15],
        ['c', 40],
      ]),
    )
  })

  it('requires at least three objects', () => {
    expect(
      computeDistributeOffsets(
        [item('a', 0, 0, 1, 1), item('b', 5, 0, 1, 1)],
        'left',
      ),
    ).toBeNull()
  })
})

describe('computeDistributeSpacingOffsets', () => {
  const items = [
    item('a', 0, 0, 10, 10),
    item('b', 20, 0, 40, 10),
    item('c', 80, 0, 20, 10),
  ]

  it('equalizes the real gaps between different-sized objects', () => {
    // 总宽 100，对象总和 70，间距 15：a 0-10，b 25-65，c 80-100（末位不动）
    const offsets = computeDistributeSpacingOffsets(items, 'h')
    expect(offsets).toEqual(new Map([['b', 5]]))
  })

  it('applies a fixed spacing anchored at the first object', () => {
    const offsets = computeDistributeSpacingOffsets(items, 'h', { spacing: 4 })
    // a: 0-10, b: 14-54, c: 58-78
    expect(offsets).toEqual(
      new Map([
        ['b', -6],
        ['c', -22],
      ]),
    )
  })

  it('keeps the key object fixed and lays out both sides', () => {
    const offsets = computeDistributeSpacingOffsets(items, 'h', {
      keyId: 'b',
      spacing: 5,
      target: 'key',
    })
    // b: 20-60 不动；a: 5-15；c: 65-85
    expect(offsets).toEqual(
      new Map([
        ['a', 5],
        ['c', -15],
      ]),
    )
  })

  it('supports two objects with a fixed spacing and negative gaps', () => {
    const pair = [item('a', 0, 0, 10, 10), item('b', 50, 0, 10, 10)]
    expect(computeDistributeSpacingOffsets(pair, 'h')).toBeNull()
    expect(computeDistributeSpacingOffsets(pair, 'h', { spacing: -2 })).toEqual(
      new Map([['b', -42]]),
    )
  })

  it.each(['h', 'v'] as const)(
    'spaces adjacent objects from the key on the %s axis',
    (direction) => {
      const objects = [
        item('a', 0, 0, 10, 10),
        item('b', 30, 30, 20, 20),
        item('key', 80, 80, 30, 30),
        item('c', 150, 150, 15, 15),
        item('d', 200, 200, 40, 40),
      ]
      expect(
        computeDistributeSpacingOffsets([...objects].reverse(), direction, {
          keyId: 'key',
          spacing: 5,
          target: 'key',
        }),
      ).toEqual(
        new Map([
          ['a', 40],
          ['b', 25],
          ['c', -35],
          ['d', -65],
        ]),
      )
    },
  )

  it('keeps the endpoints fixed with automatic spacing even for the key target', () => {
    expect(
      computeDistributeSpacingOffsets(items, 'h', {
        keyId: 'b',
        target: 'key',
      }),
    ).toEqual(new Map([['b', 5]]))
  })

  it('falls back to adjacent spacing when the key is missing', () => {
    expect(
      computeDistributeSpacingOffsets(items, 'h', {
        keyId: 'missing',
        spacing: 4,
        target: 'key',
      }),
    ).toEqual(computeDistributeSpacingOffsets(items, 'h', { spacing: 4 }))
  })

  it('spreads across the page for the page target and works vertically', () => {
    const vertical = [
      item('a', 0, 10, 10, 20),
      item('b', 0, 40, 10, 40),
      item('c', 0, 100, 10, 20),
    ]
    // 页面高 200，总高 80，间距 60
    const offsets = computeDistributeSpacingOffsets(vertical, 'v', {
      pageBounds,
      target: 'page',
    })
    expect(offsets).toEqual(
      new Map([
        ['a', -10],
        ['b', 40],
        ['c', 80],
      ]),
    )
  })
})
