import { beforeEach, describe, expect, it } from 'vitest'

import type { ElementNode } from '../../core/types'
import type { TableProps } from '../../elements/table/table-style'

import { createElement, createPage } from '../../core/document-model'
import { elementRegistry, ElementRegistry } from '../../core/element-registry'
import { resizeRectByHandle } from '../../core/geometry'
import {
  getElementSelectionBox,
  getLayoutBounds,
} from '../../core/layout-bounds'
import { registerBuiltinElements } from '../../elements'
import { createAnchor } from '../../elements/pen/geometry'
import {
  createTablePreviewProps,
  measureTablePreview,
} from '../../elements/table/table-preview'
import { normalizeTableProps } from '../../elements/table/table-style'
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
  it('resizes a painted path from its visible box and keeps the opposite edge fixed', () => {
    const node = createElement('pen-path', {
      height: 20,
      props: {
        anchors: [createAnchor({ x: 0, y: 5 }), createAnchor({ x: 20, y: 5 })],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      width: 20,
      x: 15,
      y: 20,
    })
    const before = getElementSelectionBox(node)
    const resize = createStrategy([node], { handle: 'e' })
    const result = resize(
      { x: before.x + before.width + 12, y: 0 },
      { x: before.x + before.width, y: 0 },
    )
    const after = getElementSelectionBox({
      ...node,
      ...result.patches[0].patch,
    })
    expect(after.x).toBeCloseTo(before.x)
    expect(after.width).toBeCloseTo(before.width + 12)
    expect(after.y).toBeCloseTo(before.y)
    expect(after.height).toBeCloseTo(before.height)
  })

  it('keeps the opposite painted edge fixed while resizing a rotated path', () => {
    const node = createElement('pen-path', {
      height: 20,
      props: {
        anchors: [createAnchor({ x: 2, y: 5 }), createAnchor({ x: 16, y: 5 })],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      rotation: 90,
      width: 20,
      x: 15,
      y: 20,
    })
    const before = getElementSelectionBox(node)
    const resize = createStrategy([node], { handle: 'e' })
    const result = resize({ x: 0, y: 12 }, { x: 0, y: 0 })
    const after = getElementSelectionBox({
      ...node,
      ...result.patches[0].patch,
    })
    expect(after.width).toBeCloseTo(before.width + 12)
    expect(after.x + after.width / 2).toBeCloseTo(before.x + before.width / 2)
    expect(after.y + after.height / 2 - after.width / 2).toBeCloseTo(
      before.y + before.height / 2 - before.width / 2,
    )
  })
  it('preserves a custom element aspect ratio when its painted box has a different ratio', () => {
    const definition = elementRegistry.get('rect')
    if (!definition) {
      throw new Error('Missing rectangle definition')
    }
    const elements = new ElementRegistry()
    elements.register({
      ...definition,
      aspectRatio: 2,
      getLayoutBounds(node) {
        return {
          height: node.height * 2,
          width: node.width,
          x: node.x,
          y: node.y - node.height / 2,
        }
      },
      useLayoutBoundsForSelection: true,
    })
    const node = createElement('rect', { height: 10, width: 20, x: 20, y: 20 })
    const resize = createStrategy([node], { elements, handle: 'ne' })
    const result = resize({ x: 10, y: -10 }, { x: 0, y: 0 })
    expect(result.patches[0].patch).toMatchObject({
      height: 15,
      width: 30,
      x: 20,
      y: 12.5,
    })
  })

  it('scales a group from its actual page bounds rather than a rotated selection box', () => {
    const path = createElement('pen-path', {
      height: 30,
      props: {
        anchors: [createAnchor({ x: 2, y: 3 }), createAnchor({ x: 16, y: 8 })],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      rotation: 35,
      width: 20,
      x: 45,
      y: 45,
    })
    const nodes = [
      path,
      createElement('rect', { height: 5, width: 5, x: 50, y: 53 }),
    ]
    const bounds = getLayoutBounds(nodes)
    if (!bounds) {
      throw new Error('Missing group bounds')
    }
    const resize = createStrategy(nodes, { keepRatio: true })
    const result = resize({ x: bounds.width, y: bounds.height }, { x: 0, y: 0 })
    const resized = result.patches[0].patch
    expect(resized.width).toBeCloseTo(path.width * 2, 1)
    expect(resized.height).toBeCloseTo(path.height * 2, 1)
    expect(resized.x).toBeCloseTo(bounds.x + (path.x - bounds.x) * 2, 1)
    expect(resized.y).toBeCloseTo(bounds.y + (path.y - bounds.y) * 2, 1)
  })

  it.each(['rows', 'guide', 'grid', 'margin', 'fixed height'] as const)(
    'handles table bottom resizing with %s',
    (mode) => {
      const node = createElement('table', {
        height: 40,
        width: 120,
        x: 10,
        y: 10,
      })
      const props = normalizeTableProps(node.props) as unknown as TableProps
      props.pagination = {
        ...props.pagination,
        crossPage: true,
        fillEmptyRows: true,
        fixedRows: true,
        rowsPerPage: 5,
      }
      if (mode === 'fixed height') {
        props.heightMode = 'fixed'
      }
      node.props = { ...props }
      const { baseHeightMm, rowHeightMm } = measureTablePreview(
        createTablePreviewProps(props),
        node.width,
      )
      const target = Math.ceil((baseHeightMm + rowHeightMm * 2) * 100) / 100
      const proposed = target + 0.2
      const page = createPage(200, 200)
      if (mode === 'guide') {
        page.guides = [
          {
            id: 'guide',
            orientation: 'horizontal',
            position: node.y + proposed + 0.1,
          },
        ]
      }
      if (mode === 'margin') {
        page.margins = {
          bottom: page.height - node.y - target + 0.1,
          left: 0,
          right: 0,
          top: 0,
        }
      }
      const resize = createStrategy([node], {
        handle: 's',
        page,
        snap: {
          gridSize: node.y + proposed,
          snapElements: false,
          snapGrid: mode === 'grid',
          snapGuides: mode === 'guide',
          threshold: 0.5,
        },
      })
      const result = resize({ x: 10, y: node.y + proposed }, { x: 10, y: 50 })
      let expected = proposed
      if (mode === 'rows') {
        expected = target
      } else if (mode === 'guide') {
        expected += 0.1
      }
      expect(result.patches[0].patch.height).toBeCloseTo(expected, 5)
    },
  )

  it.each(['e', 's', 'se', 'nw'] as const)(
    'keeps a QR code square when resizing from %s',
    (handle) => {
      const node = createElement('qrcode', {
        height: 24,
        width: 24,
        x: 10,
        y: 10,
      })
      const resize = createStrategy([node], { handle })
      const result = resize({ x: 55, y: 45 }, { x: 34, y: 34 })
      const patch = result.patches[0].patch
      expect(patch.width).toBe(patch.height)
      expect(patch.width).toBeGreaterThanOrEqual(1)
    },
  )

  it('preserves the square ratio when snapping a QR code to a guide', () => {
    const node = createElement('qrcode', { width: 24, x: 10, y: 10 })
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
    const result = resize({ x: 44, y: 22 }, { x: 34, y: 22 })
    expect(result.patches[0].patch).toMatchObject({
      height: 35,
      width: 35,
      x: 10,
      y: 4.5,
    })
    expect(result.vLines).toEqual([45])
  })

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
    const start = { x: 30, y: 20 }
    const mouse = { x: 50, y: 30 }
    const result = resize(mouse, start)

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

    Object.assign(first, result.patches[0].patch)
    Object.assign(line, result.patches[1].patch)
    expect(resize(mouse, start)).toEqual(result)
    expect(resize(start, start).patches).toEqual([
      { id: first.id, patch: { height: 10, width: 10, x: 10, y: 10 } },
      {
        id: line.id,
        patch: {
          height: 10,
          points: [
            { x: 20, y: 10 },
            { x: 30, y: 20 },
          ],
          rotation: 0,
          width: 10,
          x: 20,
          y: 10,
        },
      },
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
