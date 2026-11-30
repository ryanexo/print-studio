import type { Point, Rect } from '../../core/geometry'
import type { ElementNode, PageNode } from '../../core/types'
import type { PastePosition } from '../../designer-types'

import { globalToLocal, localToGlobal } from '../../core/coordinate-space'
import {
  isPointNode,
  pointsAabb,
  rotatedAabb,
  unionRects,
} from '../../core/geometry'

const FIT_TOLERANCE_MM = 1e-9
const ZERO = { x: 0, y: 0 }

function centerOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

function fitsPage(
  bounds: Rect,
  offset: Point,
  page: Pick<Rect, 'height' | 'width'>,
): boolean {
  const { x, y } = bounds
  return (
    x + offset.x >= -FIT_TOLERANCE_MM &&
    y + offset.y >= -FIT_TOLERANCE_MM &&
    x + offset.x + bounds.width <= page.width + FIT_TOLERANCE_MM &&
    y + offset.y + bounds.height <= page.height + FIT_TOLERANCE_MM
  )
}

export function resolvePastePlacement(options: {
  active: PageNode
  cursor: null | Point
  nodes: readonly ElementNode[]
  originOf: (id: string) => Point | undefined
  pages: readonly PageNode[]
  position: PastePosition
  sourceOrigins: ReadonlyMap<string, Point>
  viewportCenter: Point | undefined
}): { offsetOf: (id: string) => Point; page: PageNode } {
  const {
    active,
    cursor,
    nodes,
    originOf,
    pages,
    position,
    sourceOrigins,
    viewportCenter,
  } = options
  // 以首个源页面作基准，跨页面选区也保留对象之间的文档距离。
  const first = nodes[0]
  const reference = first ? sourceOrigins.get(first.id) : undefined
  function relativeOffset(id: string): Point {
    const origin = sourceOrigins.get(id)
    return origin && reference ? globalToLocal(reference, origin) : ZERO
  }

  const bounds = unionRects(
    nodes.map((node) => {
      const { x, y } = relativeOffset(node.id)
      const bounds = isPointNode(node)
        ? pointsAabb(node.points)
        : rotatedAabb(node, node.rotation)
      return { ...bounds, x: bounds.x + x, y: bounds.y + y }
    }),
  )
  if (!bounds) {
    return { offsetOf: () => ZERO, page: active }
  }

  const center = centerOf(bounds)
  let page = active
  let translation = globalToLocal(center, {
    x: active.width / 2,
    y: active.height / 2,
  })
  if (position === 'same-page-position') {
    if (fitsPage(bounds, ZERO, active)) {
      translation = ZERO
    }
  } else {
    const target = position === 'cursor' ? cursor : viewportCenter
    // 页面外的画布仅为留白；只有容纳完整选区的页面才是有效落点。
    const candidates = [
      active,
      ...pages.filter((candidate) => candidate.id !== active.id),
    ]
    for (const candidate of candidates) {
      const origin = originOf(candidate.id)
      if (!origin) {
        continue
      }
      let offset: Point
      if (position === 'in-place' && reference) {
        offset = globalToLocal(origin, reference)
      } else if (position !== 'in-place' && target) {
        offset = globalToLocal(localToGlobal(origin, center), target)
      } else {
        break
      }
      if (fitsPage(bounds, offset, candidate)) {
        page = candidate
        translation = offset
        break
      }
    }
  }

  return {
    offsetOf(id) {
      return localToGlobal(translation, relativeOffset(id))
    },
    page,
  }
}
