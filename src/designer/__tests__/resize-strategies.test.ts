import { beforeEach, describe, expect, it } from 'vitest'

import type { ElementNode } from '@/core/types'

import { createElement, createPage } from '@/core/document-model'
import { resizeRectByHandle } from '@/core/geometry'
import { registerBuiltinElements } from '@/elements'

import { createResizeStrategy } from '../interactions/resize-strategies'

beforeEach(() => {
  registerBuiltinElements()
})

function createStrategy(
  nodes: ElementNode[],
  overrides: Partial<Parameters<typeof createResizeStrategy>[1]> = {},
) {
  const strategy = createResizeStrategy(nodes, {
    excludeIds: new Set(nodes.map((node) => node.id)),
    handle: 'se',
    keepRatio: false,
    page: createPage(200, 200),
    snap: {
      gridSize: 1,
      snapElements: false,
      snapGrid: false,
      snapGuides: false,
      threshold: 0.01,
    },
    ...overrides,
  })
  if (!strategy) {
    throw new Error('Missing resize strategy')
  }
  return strategy
}

describe('resize strategies', () => {
  it('returns no strategy for an empty selection', () => {
    const page = createPage()
    expect(
      createResizeStrategy([], {
        excludeIds: new Set(),
        handle: 'se',
        keepRatio: false,
        page,
        snap: {
          gridSize: 1,
          snapElements: false,
          snapGrid: false,
          snapGuides: false,
          threshold: 1,
        },
      }),
    ).toBeUndefined()
  })

  it('resizes a single node from its initial geometry without mutating it', () => {
    const node = createElement('rect', { height: 10, width: 20, x: 10, y: 10 })
    const resize = createStrategy([node], { keepRatio: true })
    const result = resize({ x: 50, y: 25 }, { x: 30, y: 20 })

    expect(result.patches).toEqual([
      {
        id: node.id,
        patch: { height: 20, width: 40, x: 10, y: 10 },
      },
    ])
    expect(node).toMatchObject({ height: 10, width: 20, x: 10, y: 10 })
  })

  it('snaps moving edges to guides and keeps opposite edges fixed', () => {
    const node = createElement('rect', { height: 10, width: 20, x: 10, y: 10 })
    const page = createPage(200, 200)
    page.guides = [{ id: 'guide', orientation: 'vertical', position: 45 }]
    const resize = createStrategy([node], {
      handle: 'e',
      page,
      snap: {
        gridSize: 1,
        snapElements: false,
        snapGrid: false,
        snapGuides: true,
        threshold: 2,
      },
    })

    const result = resize({ x: 44, y: 15 }, { x: 30, y: 15 })
    expect(result.patches[0].patch).toEqual({
      height: 10,
      width: 35,
      x: 10,
      y: 10,
    })
    expect(result.vLines).toEqual([45])
  })

  it('uses rotated geometry without applying axis-aligned edge snapping', () => {
    const node = createElement('rect', {
      height: 10,
      rotation: 45,
      width: 20,
      x: 10,
      y: 10,
    })
    const mouse = { x: 50, y: 30 }
    const start = { x: 30, y: 20 }
    const resize = createStrategy([node])
    const result = resize(mouse, start)

    expect(result.patches[0].patch).toEqual(
      resizeRectByHandle(node, 45, 'se', mouse, start),
    )
    expect(result.hLines).toEqual([])
    expect(result.vLines).toEqual([])
  })

  it('scales groups including point-based members around the shared anchor', () => {
    const first = createElement('rect', {
      height: 10,
      width: 10,
      x: 10,
      y: 10,
    })
    const line = createElement('line', {
      height: 10,
      points: [
        { x: 20, y: 10 },
        { x: 30, y: 20 },
      ],
      width: 10,
      x: 20,
      y: 10,
    })
    const resize = createStrategy([first, line])
    const result = resize({ x: 50, y: 30 }, { x: 30, y: 20 })

    expect(result.patches[0].patch).toEqual({
      height: 20,
      width: 20,
      x: 10,
      y: 10,
    })
    expect(result.patches[1].patch.points).toEqual([
      { x: 30, y: 10 },
      { x: 50, y: 30 },
    ])
  })

  it('clamps group scaling when the smallest member reaches its minimum size', () => {
    const first = createElement('rect', { height: 10, width: 2, x: 10, y: 10 })
    const second = createElement('rect', {
      height: 10,
      width: 20,
      x: 20,
      y: 10,
    })
    const resize = createStrategy([first, second])
    const result = resize({ x: 11, y: 20 }, { x: 40, y: 20 })

    expect(result.patches[0].patch.width).toBe(1)
    expect(result.patches[1].patch.width).toBe(10)
  })
})
