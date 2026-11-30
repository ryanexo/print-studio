import { describe, expect, it } from 'vitest'

import { createPage } from '../../core/document-model'
import { registerBuiltinElements } from '../../elements'
import {
  computeEdgeSnap,
  computePointSnap,
  computeSnap,
} from '../interactions/snap'

registerBuiltinElements()

const page = createPage(100, 100, 'Page', {
  margins: { bottom: 15, left: 10, right: 20, top: 25 },
})
const options = {
  gridSize: 5,
  snapElements: false,
  snapGrid: false,
  snapGuides: false,
  snapMargins: true,
  threshold: 0.5,
}

describe('margin snapping', () => {
  it('snaps moves to the content edges without changing the page', () => {
    const result = computeSnap(
      { height: 10, width: 10, x: 10.2, y: 25.2 },
      page,
      new Set(),
      options,
    )
    expect(result.dx).toBeCloseTo(-0.2)
    expect(result.dy).toBeCloseTo(-0.2)
    expect(result.vLines).toEqual([10])
    expect(result.hLines).toEqual([25])
    expect(page.elements).toEqual([])
  })

  it('snaps resize edges and point vertices using the same boundaries', () => {
    const edge = computeEdgeSnap(79.8, 84.8, page, new Set(), options)
    expect(edge.dx).toBeCloseTo(0.2)
    expect(edge.dy).toBeCloseTo(0.2)
    expect(
      computePointSnap({ x: 79.8, y: 84.8 }, page, new Set(), options),
    ).toEqual({
      hLines: [85],
      vLines: [80],
      x: 80,
      y: 85,
    })
  })

  it('disables margin snapping independently and preserves paper-edge snapping', () => {
    const disabled = { ...options, snapMargins: false }
    expect(
      computePointSnap({ x: 10.2, y: 25.2 }, page, new Set(), disabled),
    ).toMatchObject({
      x: 10.2,
      y: 25.2,
    })
    expect(
      computePointSnap({ x: 0.2, y: 99.8 }, page, new Set(), disabled),
    ).toMatchObject({
      x: 0,
      y: 100,
    })
  })
})
