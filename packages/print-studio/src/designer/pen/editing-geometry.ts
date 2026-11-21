import type { Point } from '@/core/geometry'
import type { ElementNode } from '@/core/types'
import type { ElementPatch } from '@/designer-types'
import type { PenAnchor } from '@/elements/pen/geometry'

import { createPenPatch, readPenPath } from '@/elements/pen/geometry'

export type PenControl = keyof PenAnchor

export function penPointToPage(node: ElementNode, point: Point): Point {
  const path = readPenPath(node.props)
  const radians = (node.rotation * Math.PI) / 180
  const x = (point.x / path.viewWidth - 0.5) * node.width
  const y = (point.y / path.viewHeight - 0.5) * node.height
  return {
    x: node.x + node.width / 2 + x * Math.cos(radians) - y * Math.sin(radians),
    y: node.y + node.height / 2 + x * Math.sin(radians) + y * Math.cos(radians),
  }
}

export function penPointFromPage(node: ElementNode, point: Point): Point {
  const path = readPenPath(node.props)
  const radians = (node.rotation * Math.PI) / 180
  const x = point.x - node.x - node.width / 2
  const y = point.y - node.y - node.height / 2
  return {
    x:
      ((x * Math.cos(radians) + y * Math.sin(radians)) / node.width + 0.5) *
      path.viewWidth,
    y:
      ((-x * Math.sin(radians) + y * Math.cos(radians)) / node.height + 0.5) *
      path.viewHeight,
  }
}

export function movePenControl(
  anchor: PenAnchor,
  control: PenControl,
  point: Point,
  independent: boolean,
): PenAnchor {
  const result = {
    incoming: { ...anchor.incoming },
    outgoing: { ...anchor.outgoing },
    point: { ...anchor.point },
  }
  result[control] = point
  if (control === 'point') {
    for (const handle of ['incoming', 'outgoing'] as const) {
      result[handle] = {
        x: anchor[handle].x + point.x - anchor.point.x,
        y: anchor[handle].y + point.y - anchor.point.y,
      }
    }
  } else if (!independent) {
    const opposite = control === 'incoming' ? 'outgoing' : 'incoming'
    result[opposite] = {
      x: 2 * anchor.point.x - point.x,
      y: 2 * anchor.point.y - point.y,
    }
  }
  return result
}

/** 重新定界时保持已有缩放和旋转，让未修改的锚点在页面上保持原位。 */
export function createPenEditPatch(
  node: ElementNode,
  anchors: PenAnchor[],
): ElementPatch {
  const path = readPenPath(node.props)
  const patch = createPenPatch(anchors, path.closed)
  const center = penPointToPage(node, {
    x: patch.x + patch.width / 2,
    y: patch.y + patch.height / 2,
  })
  const width = (patch.width / path.viewWidth) * node.width
  const height = (patch.height / path.viewHeight) * node.height
  return {
    height,
    props: {
      ...node.props,
      anchors: patch.props.anchors,
      viewHeight: patch.height,
      viewWidth: patch.width,
    },
    width,
    x: center.x - width / 2,
    y: center.y - height / 2,
  }
}
