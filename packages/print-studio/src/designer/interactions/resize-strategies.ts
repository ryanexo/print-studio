import type { ElementRegistry } from '../../core/element-registry'
import type { HandleId, Point, Rect } from '../../core/geometry'
import type { ElementNode, PageNode } from '../../core/types'
import type { SnapOptions } from './snap'

import { elementRegistry } from '../../core/element-registry'
import {
  constrainElementSize,
  getElementMinSize,
} from '../../core/element-transform'
import {
  HANDLE_DIRS,
  nodeGeometrySnapshot,
  rectCenter,
  resizeRectByHandle,
  rotateVector,
  scaleNodePatch,
} from '../../core/geometry'
import {
  getElementSelectionBox,
  getLayoutBounds,
} from '../../core/layout-bounds'
import { round } from '../../core/units'
import { computeEdgeSnap } from './snap'

interface ResizeOptions {
  elements?: ElementRegistry
  excludeIds: Set<string>
  handle: HandleId
  keepRatio: boolean
  page: PageNode
  snap: SnapOptions
}

interface ResizeResult {
  hLines: number[]
  patches: { id: string; patch: Partial<ElementNode> }[]
  vLines: number[]
}

type ResizeStrategy = (
  mouse: Point,
  startPoint: Point,
  keepRatio?: boolean,
) => ResizeResult

function applyEdgeSnapToRect(
  next: Rect,
  options: ResizeOptions,
  minimum: { height: number; width: number },
): {
  hasVerticalSnap: boolean
  hLines: number[]
  rect: Rect
  vLines: number[]
} {
  const directions = HANDLE_DIRS[options.handle]
  let movingX: null | number = null
  let movingY: null | number = null
  if (directions.u !== 0) {
    movingX = directions.u === 1 ? next.x + next.width : next.x
  }
  if (directions.v !== 0) {
    movingY = directions.v === 1 ? next.y + next.height : next.y
  }

  const snap = computeEdgeSnap(
    movingX,
    movingY,
    options.page,
    options.excludeIds,
    { ...options.snap, elements: options.elements ?? options.snap.elements },
  )
  let rect = next
  if (movingX !== null && snap.dx !== 0) {
    const anchorX = directions.u === 1 ? next.x : next.x + next.width
    const edgeX =
      directions.u === 1
        ? Math.max(movingX + snap.dx, anchorX + minimum.width)
        : Math.min(movingX + snap.dx, anchorX - minimum.width)
    rect = {
      ...rect,
      width: Math.abs(edgeX - anchorX),
      x: directions.u === 1 ? anchorX : edgeX,
    }
  }

  if (movingY !== null && snap.dy !== 0) {
    const anchorY = directions.v === 1 ? next.y : next.y + next.height
    const edgeY =
      directions.v === 1
        ? Math.max(movingY + snap.dy, anchorY + minimum.height)
        : Math.min(movingY + snap.dy, anchorY - minimum.height)
    rect = {
      ...rect,
      height: Math.abs(edgeY - anchorY),
      y: directions.v === 1 ? anchorY : edgeY,
    }
  }

  return {
    hasVerticalSnap:
      movingY !== null &&
      (snap.hLines.length > 0 ||
        (options.snap.snapGrid && options.snap.gridSize > 0)),
    hLines: snap.hLines,
    rect: {
      height: round(rect.height),
      width: round(rect.width),
      x: round(rect.x),
      y: round(rect.y),
    },
    vLines: snap.vLines,
  }
}

/** 沿局部轴将缩放后的选择框映射回节点矩形。 */
function createSelectionResizeMapping(node: ElementNode, box: Rect) {
  const nodeCenter = rectCenter(node)
  const boxCenter = rectCenter(box)
  const offset = rotateVector(
    { x: nodeCenter.x - boxCenter.x, y: nodeCenter.y - boxCenter.y },
    -node.rotation,
  )
  const widthFactor = box.width / node.width
  const heightFactor = box.height / node.height

  function toNodeRect(rect: Rect): Rect {
    const center = rectCenter(rect)
    const width = rect.width / widthFactor
    const height = rect.height / heightFactor
    const scaledOffset = rotateVector(
      {
        x: offset.x * (rect.width / box.width),
        y: offset.y * (rect.height / box.height),
      },
      node.rotation,
    )
    return {
      height,
      width,
      x: center.x + scaledOffset.x - width / 2,
      y: center.y + scaledOffset.y - height / 2,
    }
  }

  return { heightFactor, toNodeRect, widthFactor }
}

function createSingleResizeStrategy(
  node: ElementNode,
  options: ResizeOptions,
): ResizeStrategy {
  const minimum = getElementMinSize(node, options.elements)
  const definition = (options.elements ?? elementRegistry).get(node.type)
  const box = getElementSelectionBox(node, options.elements)
  const mapping =
    box === node ? undefined : createSelectionResizeMapping(node, box)
  const widthFactor = mapping?.widthFactor ?? 1
  const heightFactor = mapping?.heightFactor ?? 1
  const aspectRatio =
    definition?.aspectRatio &&
    (definition.aspectRatio * widthFactor) / heightFactor
  const resizeMinimum = {
    height: minimum.height * heightFactor,
    width: minimum.width * widthFactor,
  }

  return function resizeSingle(
    mouse,
    startPoint,
    keepRatio = options.keepRatio,
  ) {
    const next = resizeRectByHandle(
      box,
      node.rotation,
      options.handle,
      mouse,
      startPoint,
      {
        aspectRatio,
        keepRatio,
        minHeight: resizeMinimum.height,
        minWidth: resizeMinimum.width,
      },
    )
    const snapped =
      node.rotation === 0
        ? applyEdgeSnapToRect(next, options, resizeMinimum)
        : { hasVerticalSnap: false, hLines: [], rect: next, vLines: [] }
    if (
      node.rotation === 0 &&
      HANDLE_DIRS[options.handle].v === 1 &&
      !aspectRatio &&
      !keepRatio &&
      !snapped.hasVerticalSnap &&
      definition?.snapResizeHeight
    ) {
      const threshold = options.snap.threshold
      const target = definition.snapResizeHeight({
        height: next.height / heightFactor,
        node,
        page: options.page,
        threshold,
        width: snapped.rect.width / widthFactor,
      })
      if (target !== undefined) {
        const height = round(target) * heightFactor
        if (
          Number.isFinite(height) &&
          height >= resizeMinimum.height &&
          Math.abs(height - next.height) <= threshold
        ) {
          snapped.rect.height = height
        }
      }
    }
    if ((aspectRatio || keepRatio) && node.rotation === 0) {
      const directions = HANDLE_DIRS[options.handle]
      snapped.rect = resizeRectByHandle(
        box,
        0,
        options.handle,
        {
          x: startPoint.x + directions.u * (snapped.rect.width - box.width),
          y: startPoint.y + directions.v * (snapped.rect.height - box.height),
        },
        startPoint,
        {
          aspectRatio,
          keepRatio,
          minHeight: resizeMinimum.height,
          minWidth: resizeMinimum.width,
        },
      )
    }

    const rect = mapping?.toNodeRect(snapped.rect) ?? snapped.rect
    const patch = constrainElementSize(node, { ...rect }, options.elements)
    const directions = HANDLE_DIRS[options.handle]
    if (mapping) {
      const widthDelta = (patch.width ?? rect.width) - rect.width
      const heightDelta = (patch.height ?? rect.height) - rect.height
      const boxOffset = rotateVector(
        {
          x: (directions.u * widthDelta * widthFactor) / 2,
          y: (directions.v * heightDelta * heightFactor) / 2,
        },
        node.rotation,
      )
      const constrained = mapping.toNodeRect({
        height: snapped.rect.height + heightDelta * heightFactor,
        width: snapped.rect.width + widthDelta * widthFactor,
        x: snapped.rect.x + boxOffset.x - (widthDelta * widthFactor) / 2,
        y: snapped.rect.y + boxOffset.y - (heightDelta * heightFactor) / 2,
      })
      patch.x = constrained.x
      patch.y = constrained.y
    } else if (directions.v === -1 && typeof patch.height === 'number') {
      const extraHeight = patch.height - rect.height
      const offset = rotateVector({ x: 0, y: -extraHeight / 2 }, node.rotation)
      patch.x = rect.x + offset.x
      patch.y = rect.y + offset.y - extraHeight / 2
    }
    return {
      hLines: snapped.hLines,
      patches: [{ id: node.id, patch }],
      vLines: snapped.vLines,
    }
  }
}

function createGroupResizeStrategy(
  nodes: ElementNode[],
  options: ResizeOptions,
): ResizeStrategy | undefined {
  const bounds = getLayoutBounds(nodes, options.elements)
  if (!bounds) {
    return undefined
  }

  const directions = HANDLE_DIRS[options.handle]
  const anchor: Point = {
    x: bounds.x + ((1 - directions.u) / 2) * bounds.width,
    y: bounds.y + ((1 - directions.v) / 2) * bounds.height,
  }
  const minimumScale = getMinimumGroupScale(nodes, options.elements)

  return function resizeGroup(
    mouse,
    startPoint,
    keepRatio = options.keepRatio,
  ) {
    const next = resizeRectByHandle(
      bounds,
      0,
      options.handle,
      mouse,
      startPoint,
      { minSize: 2 },
    )
    const snapped = applyEdgeSnapToRect(next, options, { height: 2, width: 2 })
    let scaleX = getGroupScale(snapped.rect.width, bounds.width, minimumScale.x)
    let scaleY = getGroupScale(
      snapped.rect.height,
      bounds.height,
      minimumScale.y,
    )
    if (keepRatio) {
      const scale = Math.max(scaleX, scaleY)
      scaleX = Math.max(scale, minimumScale.x)
      scaleY = Math.max(scale, minimumScale.y)
    }

    return {
      hLines: snapped.hLines,
      patches: nodes.map((node) => {
        return {
          id: node.id,
          patch: constrainElementSize(
            node,
            scaleNodePatch(node, anchor, scaleX, scaleY),
            options.elements,
          ),
        }
      }),
      vLines: snapped.vLines,
    }
  }
}

function getGroupScale(size: number, start: number, minimum: number): number {
  return Math.max(start > 0 ? size / start : 1, minimum)
}

function getMinimumGroupScale(
  nodes: ElementNode[],
  elements = elementRegistry,
): Point {
  let scaleX = 0
  let scaleY = 0
  for (const node of nodes) {
    const minimum = getElementMinSize(node, elements)
    scaleX = Math.max(scaleX, node.width > 0 ? minimum.width / node.width : 0)
    scaleY = Math.max(
      scaleY,
      node.height > 0 ? minimum.height / node.height : 0,
    )
  }

  return { x: scaleX, y: scaleY }
}

export function createResizeStrategy(
  nodes: ElementNode[],
  options: ResizeOptions,
): ResizeStrategy | undefined {
  // 每帧的指针位移都相对拖拽起点计算，因此几何基准必须独立于文档的实时更新。
  const startNodes = nodes.map((node) => {
    return { ...node, ...nodeGeometrySnapshot(node) }
  })
  if (startNodes.length === 1) {
    return createSingleResizeStrategy(startNodes[0], options)
  }

  return createGroupResizeStrategy(startNodes, options)
}
