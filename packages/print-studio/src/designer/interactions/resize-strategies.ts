import type { ElementRegistry } from '@/core/element-registry'
import type { HandleId, Point, Rect } from '@/core/geometry'
import type { ElementNode, PageNode } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import {
  constrainElementSize,
  getElementMinSize,
} from '@/core/element-transform'
import {
  HANDLE_DIRS,
  nodeGeometrySnapshot,
  resizeRectByHandle,
  scaleNodePatch,
  unionRects,
} from '@/core/geometry'
import { round } from '@/core/units'

import type { SnapOptions } from './snap'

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
    options.snap,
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

function createSingleResizeStrategy(
  node: ElementNode,
  options: ResizeOptions,
): ResizeStrategy {
  const start = nodeGeometrySnapshot(node)
  const minimum = getElementMinSize(node, options.elements)
  const definition = (options.elements ?? elementRegistry).get(node.type)
  const aspectRatio = definition?.aspectRatio

  return function resizeSingle(
    mouse,
    startPoint,
    keepRatio = options.keepRatio,
  ) {
    const next = resizeRectByHandle(
      start,
      node.rotation,
      options.handle,
      mouse,
      startPoint,
      {
        aspectRatio,
        keepRatio,
        minHeight: minimum.height,
        minWidth: minimum.width,
      },
    )
    const snapped =
      node.rotation === 0
        ? applyEdgeSnapToRect(next, options, minimum)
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
        height: next.height,
        node,
        page: options.page,
        threshold,
        width: snapped.rect.width,
      })
      if (target !== undefined) {
        const height = round(target)
        if (
          Number.isFinite(height) &&
          height >= minimum.height &&
          Math.abs(height - next.height) <= threshold
        ) {
          snapped.rect.height = height
        }
      }
    }
    if ((aspectRatio || keepRatio) && node.rotation === 0) {
      const directions = HANDLE_DIRS[options.handle]
      snapped.rect = resizeRectByHandle(
        start,
        0,
        options.handle,
        {
          x: startPoint.x + directions.u * (snapped.rect.width - start.width),
          y: startPoint.y + directions.v * (snapped.rect.height - start.height),
        },
        startPoint,
        {
          aspectRatio,
          keepRatio,
          minHeight: minimum.height,
          minWidth: minimum.width,
        },
      )
    }

    const patch = constrainElementSize(node, snapped.rect, options.elements)
    if (
      HANDLE_DIRS[options.handle].v === -1 &&
      typeof patch.height === 'number'
    ) {
      const extraHeight = patch.height - snapped.rect.height
      const radians = (node.rotation * Math.PI) / 180
      patch.x = snapped.rect.x + (Math.sin(radians) * extraHeight) / 2
      patch.y = snapped.rect.y - ((1 + Math.cos(radians)) * extraHeight) / 2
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
  const snapshots = nodes.map((node) => {
    return { geometry: nodeGeometrySnapshot(node), node }
  })
  const bounds = unionRects(snapshots.map((snapshot) => snapshot.geometry))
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
    let scaleX = Math.max(snapped.rect.width / bounds.width, minimumScale.x)
    let scaleY = Math.max(snapped.rect.height / bounds.height, minimumScale.y)
    if (keepRatio) {
      const scale = Math.max(scaleX, scaleY)
      scaleX = Math.max(scale, minimumScale.x)
      scaleY = Math.max(scale, minimumScale.y)
    }

    return {
      hLines: snapped.hLines,
      patches: snapshots.map(({ geometry, node }) => {
        return {
          id: node.id,
          patch: constrainElementSize(
            node,
            scaleNodePatch(geometry, anchor, scaleX, scaleY),
            options.elements,
          ),
        }
      }),
      vLines: snapped.vLines,
    }
  }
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
  if (nodes.length === 1) {
    return createSingleResizeStrategy(nodes[0], options)
  }

  return createGroupResizeStrategy(nodes, options)
}
