/**
 * 缩放与旋转交互：
 *  - 单选：resizeRectByHandle 处理带旋转的缩放；旋转手柄围绕元素中心旋转
 *  - 多选：整体包围盒缩放，按锚点线性缩放每个成员（成员保持自身旋转角）
 *  - 缩放吸附：被拖动的边吸附到元素边/中心、参考线、页面边/中心（轴对齐时）
 */

import type { HandleId, Point, Rect } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { ElementNode, PageNode } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import {
  nodeGeometrySnapshot,
  normalizeDegrees,
  resizeRectByHandle,
  scaleNodePatch,
} from '@/core/geometry'
import { startPointerDrag } from '@/core/pointer-drag'
import { round } from '@/core/units'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { useEditorStore } from '@/designer/stores/editor-store'

import type { SnapOptions } from './snap'

import { computeEdgeSnap, snapThresholdMm } from './snap'

/** 全局默认最小尺寸（mm）：元素未注册 getMinSize 时使用 */
const DEFAULT_MIN_SIZE = 1

/** 元素的缩放下限：注册了 getMinSize 的类型用注册值，否则用全局默认 */
function minSizeOfNode(node: ElementNode): { height: number; width: number } {
  const min = elementRegistry
    .get(node.type)
    ?.getMinSize?.({ node, props: node.props })
  return {
    height: Math.max(DEFAULT_MIN_SIZE, min?.height ?? DEFAULT_MIN_SIZE),
    width: Math.max(DEFAULT_MIN_SIZE, min?.width ?? DEFAULT_MIN_SIZE),
  }
}

function pagePointFromEvent(
  session: DragSession,
  layoutOffset: Point,
  zoom: number,
): Point {
  const content = contentMmFromClient(
    session.event.clientX,
    session.event.clientY,
    zoom,
  )
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

function pagePointFromClient(
  clientX: number,
  clientY: number,
  layoutOffset: Point,
  zoom: number,
): Point {
  const content = contentMmFromClient(clientX, clientY, zoom)
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

/**
 * 把缩放吸附结果应用到手柄方向对应的"移动边"上：
 * 只调整移动边一侧，保持对侧锚边固定，并按轴夹紧最小宽/高。
 */
function applyEdgeSnapToRect(
  next: Rect,
  dirs: { u: number; v: number },
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
  min: { height: number; width: number },
): { hLines: number[]; rect: Rect; vLines: number[] } {
  const movingX =
    dirs.u === 1 ? next.x + next.width : dirs.u === -1 ? next.x : null
  const movingY =
    dirs.v === 1 ? next.y + next.height : dirs.v === -1 ? next.y : null
  const snap = computeEdgeSnap(movingX, movingY, page, excludeIds, options)

  let rect = next
  if (movingX !== null && snap.dx !== 0) {
    const anchorX = dirs.u === 1 ? next.x : next.x + next.width
    const edgeX =
      dirs.u === 1
        ? Math.max(movingX + snap.dx, anchorX + min.width)
        : Math.min(movingX + snap.dx, anchorX - min.width)
    rect = {
      ...rect,
      width: Math.abs(edgeX - anchorX),
      x: dirs.u === 1 ? anchorX : edgeX,
    }
  }
  if (movingY !== null && snap.dy !== 0) {
    const anchorY = dirs.v === 1 ? next.y : next.y + next.height
    const edgeY =
      dirs.v === 1
        ? Math.max(movingY + snap.dy, anchorY + min.height)
        : Math.min(movingY + snap.dy, anchorY - min.height)
    rect = {
      ...rect,
      height: Math.abs(edgeY - anchorY),
      y: dirs.v === 1 ? anchorY : edgeY,
    }
  }
  return {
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

export function beginResizeDrag(
  event: PointerEvent,
  handle: HandleId,
  page: PageNode,
): void {
  const store = useEditorStore()
  const nodes = store.selectedNodes.filter((node) => !node.locked)
  if (nodes.length === 0) {
    return
  }
  const target = event.currentTarget as HTMLElement
  const layout = store.pageLayouts.find((item) => item.page.id === page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.zoom
  const startMouse = pagePointFromClient(
    event.clientX,
    event.clientY,
    layoutOffset,
    zoom,
  )

  if (nodes.length === 1) {
    const node = nodes[0]
    const start: Rect = {
      height: node.height,
      width: node.width,
      x: node.x,
      y: node.y,
    }
    const min = minSizeOfNode(node)
    const excludeIds = new Set(store.selectedNodes.map((item) => item.id))
    const dirs = HANDLE_DIR_BY_ID[handle]
    const snapOptions: SnapOptions = {
      gridSize: store.settings.gridSize,
      snapElements: store.settings.snapToElements,
      snapGrid: store.settings.snapToGrid,
      snapGuides: store.settings.snapToGuides,
      threshold: snapThresholdMm(zoom),
    }
    startPointerDrag({
      onEnd(_session, moved) {
        store.snapLines = { h: [], pageId: '', v: [] }
        if (moved) {
          store.pushHistory()
        }
      },
      onMove(session) {
        const mouse = pagePointFromEvent(session, layoutOffset, zoom)
        let next = resizeRectByHandle(
          start,
          node.rotation,
          handle,
          mouse,
          session.startPoint,
          {
            keepRatio: event.shiftKey,
            minHeight: min.height,
            minWidth: min.width,
          },
        )
        let vLines: number[] = []
        let hLines: number[] = []
        if (node.rotation === 0) {
          // 轴对齐元素：被拖动的边参与吸附；旋转元素的边缘是斜线，暂不吸附
          const snapped = applyEdgeSnapToRect(
            next,
            dirs,
            page,
            excludeIds,
            snapOptions,
            min,
          )
          next = snapped.rect
          vLines = snapped.vLines
          hLines = snapped.hLines
        }
        store.updateNode(node.id, next)
        store.snapLines = { h: hLines, pageId: page.id, v: vLines }
      },
      pointerId: event.pointerId,
      startClient: { x: event.clientX, y: event.clientY },
      startPoint: startMouse,
      tag: 'resize',
      target,
      threshold: 1,
    })
    return
  }

  // 多选整体缩放
  const startBoxes = nodes.map((node) => ({
    geometry: nodeGeometrySnapshot(node),
    node,
  }))
  const startBounds = unionOfBoxes(
    startBoxes.map((box) => ({
      height: box.geometry.height,
      width: box.geometry.width,
      x: box.geometry.x,
      y: box.geometry.y,
    })),
  )
  if (!startBounds) {
    return
  }
  const dirs = HANDLE_DIR_BY_ID[handle]
  // 固定锚点：与手柄相对的包围盒角/边中点
  const anchor: Point = {
    x:
      dirs.u === 1
        ? startBounds.x
        : dirs.u === -1
          ? startBounds.x + startBounds.width
          : startBounds.x + startBounds.width / 2,
    y:
      dirs.v === 1
        ? startBounds.y
        : dirs.v === -1
          ? startBounds.y + startBounds.height
          : startBounds.y + startBounds.height / 2,
  }
  const excludeIds = new Set(store.selectedNodes.map((item) => item.id))
  const snapOptions: SnapOptions = {
    gridSize: store.settings.gridSize,
    snapElements: store.settings.snapToElements,
    snapGrid: store.settings.snapToGrid,
    snapGuides: store.settings.snapToGuides,
    threshold: snapThresholdMm(zoom),
  }
  // 整体缩放下限：任一成员触到自身最小尺寸后，包围盒该轴不再继续缩小。
  // 点驱动元素（如竖直线）宽或高可能为 0，零值轴不设下限（其几何由顶点表达）。
  let minSx = 0
  let minSy = 0
  for (const box of startBoxes) {
    const min = minSizeOfNode(box.node)
    minSx = Math.max(
      minSx,
      box.geometry.width > 0 ? min.width / box.geometry.width : 0,
    )
    minSy = Math.max(
      minSy,
      box.geometry.height > 0 ? min.height / box.geometry.height : 0,
    )
  }

  startPointerDrag({
    onEnd(_session, moved) {
      store.snapLines = { h: [], pageId: '', v: [] }
      if (moved) {
        store.pushHistory()
      }
    },
    onMove(session) {
      const mouse = pagePointFromEvent(session, layoutOffset, zoom)
      let nextBounds = resizeRectByHandle(
        startBounds,
        0,
        handle,
        mouse,
        session.startPoint,
        { minSize: 2 },
      )
      // 包围盒恒为轴对齐：被拖动的边参与吸附，吸附后锚点仍保持不动
      const snapped = applyEdgeSnapToRect(
        nextBounds,
        dirs,
        page,
        excludeIds,
        snapOptions,
        { height: 2, width: 2 },
      )
      nextBounds = snapped.rect
      const sx = Math.max(nextBounds.width / startBounds.width, minSx)
      const sy = Math.max(nextBounds.height / startBounds.height, minSy)
      for (const box of startBoxes) {
        // scaleNodePatch：点驱动元素按锚点缩放顶点，普通元素缩放定界框
        store.updateNode(
          box.node.id,
          scaleNodePatch(box.geometry, anchor, sx, sy),
        )
      }
      store.snapLines = {
        h: snapped.hLines,
        pageId: page.id,
        v: snapped.vLines,
      }
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startMouse,
    tag: 'resize',
    target,
    threshold: 1,
  })
}

export function beginRotateDrag(
  event: PointerEvent,
  nodeId: string,
  page: PageNode,
): void {
  const store = useEditorStore()
  const found = store.getNodeById(nodeId)
  if (!found || found.node.locked) {
    return
  }
  const node = found.node
  const target = event.currentTarget as HTMLElement
  const layout = store.pageLayouts.find((item) => item.page.id === page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.zoom
  const startMouse = pagePointFromClient(
    event.clientX,
    event.clientY,
    layoutOffset,
    zoom,
  )
  const center: Point = {
    x: node.x + node.width / 2,
    y: node.y + node.height / 2,
  }
  const startAngle = Math.atan2(
    startMouse.y - center.y,
    startMouse.x - center.x,
  )
  const startRotation = node.rotation

  startPointerDrag({
    onEnd(_session, moved) {
      if (moved) {
        store.pushHistory()
      }
    },
    onMove(session) {
      const mouse = pagePointFromEvent(session, layoutOffset, zoom)
      const angle = Math.atan2(mouse.y - center.y, mouse.x - center.x)
      let deg = startRotation + ((angle - startAngle) * 180) / Math.PI
      if (event.shiftKey) {
        deg = Math.round(deg / 15) * 15
      }
      store.updateNode(node.id, { rotation: round(normalizeDegrees(deg), 1) })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startMouse,
    tag: 'rotate',
    target,
    threshold: 1,
  })
}

function unionOfBoxes(rects: Rect[]): null | Rect {
  if (rects.length === 0) {
    return null
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }
  return { height: maxY - minY, width: maxX - minX, x: minX, y: minY }
}

const HANDLE_DIR_BY_ID: Record<HandleId, { u: number; v: number }> = {
  e: { u: 1, v: 0 },
  n: { u: 0, v: -1 },
  ne: { u: 1, v: -1 },
  nw: { u: -1, v: -1 },
  s: { u: 0, v: 1 },
  se: { u: 1, v: 1 },
  sw: { u: -1, v: 1 },
  w: { u: -1, v: 0 },
}
