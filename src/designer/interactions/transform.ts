/**
 * 缩放与旋转交互：
 *  - 单选：resizeRectByHandle 处理带旋转的缩放；旋转手柄围绕元素中心旋转
 *  - 多选：整体包围盒缩放，按锚点线性缩放每个成员（成员保持自身旋转角）
 *  - 缩放吸附：被拖动的边吸附到元素边/中心、参考线、页面边/中心（轴对齐时）
 */

import type { Point, Rect } from '@/core/geometry'
import { normalizeDegrees, resizeRectByHandle, scaleRectAboutAnchor, type HandleId } from '@/core/geometry'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { startPointerDrag } from '@/core/pointer-drag'
import { round } from '@/core/units'
import type { PageNode } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import type { DragSession } from '@/core/pointer-drag'
import { computeEdgeSnap, snapThresholdMm, type SnapOptions } from './snap'

function pagePointFromEvent(session: DragSession, layoutOffset: Point, zoom: number): Point {
  const content = contentMmFromClient(session.event.clientX, session.event.clientY, zoom)
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

function pagePointFromClient(clientX: number, clientY: number, layoutOffset: Point, zoom: number): Point {
  const content = contentMmFromClient(clientX, clientY, zoom)
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

/**
 * 把缩放吸附结果应用到手柄方向对应的"移动边"上：
 * 只调整移动边一侧，保持对侧锚边固定，并夹紧最小尺寸。
 */
function applyEdgeSnapToRect(
  next: Rect,
  dirs: { u: number, v: number },
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
  minSize: number,
): { rect: Rect, vLines: number[], hLines: number[] } {
  const movingX = dirs.u === 1 ? next.x + next.width : dirs.u === -1 ? next.x : null
  const movingY = dirs.v === 1 ? next.y + next.height : dirs.v === -1 ? next.y : null
  const snap = computeEdgeSnap(movingX, movingY, page, excludeIds, options)

  let rect = next
  if (movingX !== null && snap.dx !== 0) {
    const anchorX = dirs.u === 1 ? next.x : next.x + next.width
    const edgeX = dirs.u === 1
      ? Math.max(movingX + snap.dx, anchorX + minSize)
      : Math.min(movingX + snap.dx, anchorX - minSize)
    rect = { ...rect, x: dirs.u === 1 ? anchorX : edgeX, width: Math.abs(edgeX - anchorX) }
  }
  if (movingY !== null && snap.dy !== 0) {
    const anchorY = dirs.v === 1 ? next.y : next.y + next.height
    const edgeY = dirs.v === 1
      ? Math.max(movingY + snap.dy, anchorY + minSize)
      : Math.min(movingY + snap.dy, anchorY - minSize)
    rect = { ...rect, y: dirs.v === 1 ? anchorY : edgeY, height: Math.abs(edgeY - anchorY) }
  }
  return {
    rect: { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) },
    vLines: snap.vLines,
    hLines: snap.hLines,
  }
}

export function beginResizeDrag(event: PointerEvent, handle: HandleId, page: PageNode): void {
  const store = useEditorStore()
  const nodes = store.selectedNodes.filter(node => !node.locked)
  if (nodes.length === 0) {
    return
  }
  const target = event.currentTarget as HTMLElement
  const layout = store.pageLayouts.find(item => item.page.id === page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.zoom
  const startMouse = pagePointFromClient(event.clientX, event.clientY, layoutOffset, zoom)

  if (nodes.length === 1) {
    const node = nodes[0]
    const start: Rect = { x: node.x, y: node.y, width: node.width, height: node.height }
    const excludeIds = new Set(store.selectedNodes.map(item => item.id))
    const dirs = HANDLE_DIR_BY_ID[handle]
    const snapOptions: SnapOptions = {
      threshold: snapThresholdMm(zoom),
      gridSize: store.settings.gridSize,
      snapGrid: store.settings.snapToGrid,
      snapGuides: store.settings.snapToGuides,
      snapElements: store.settings.snapToElements,
    }
    startPointerDrag({
      target,
      pointerId: event.pointerId,
      tag: 'resize',
      startPoint: startMouse,
      startClient: { x: event.clientX, y: event.clientY },
      threshold: 1,
      onMove(session) {
        const mouse = pagePointFromEvent(session, layoutOffset, zoom)
        let next = resizeRectByHandle(start, node.rotation, handle, mouse, session.startPoint, {
          keepRatio: event.shiftKey,
          minSize: 1,
        })
        let vLines: number[] = []
        let hLines: number[] = []
        if (node.rotation === 0) {
          // 轴对齐元素：被拖动的边参与吸附；旋转元素的边缘是斜线，暂不吸附
          const snapped = applyEdgeSnapToRect(next, dirs, page, excludeIds, snapOptions, 1)
          next = snapped.rect
          vLines = snapped.vLines
          hLines = snapped.hLines
        }
        store.updateNode(node.id, next)
        store.snapLines = { pageId: page.id, h: hLines, v: vLines }
      },
      onEnd(_session, moved) {
        store.snapLines = { pageId: '', h: [], v: [] }
        if (moved) {
          store.pushHistory()
        }
      },
    })
    return
  }

  // 多选整体缩放
  const startBoxes = nodes.map(node => ({
    node,
    rect: { x: node.x, y: node.y, width: node.width, height: node.height },
  }))
  const startBounds = unionOfBoxes(startBoxes.map(box => box.rect))
  if (!startBounds) {
    return
  }
  const dirs = HANDLE_DIR_BY_ID[handle]
  // 固定锚点：与手柄相对的包围盒角/边中点
  const anchor: Point = {
    x: dirs.u === 1 ? startBounds.x : (dirs.u === -1 ? startBounds.x + startBounds.width : startBounds.x + startBounds.width / 2),
    y: dirs.v === 1 ? startBounds.y : (dirs.v === -1 ? startBounds.y + startBounds.height : startBounds.y + startBounds.height / 2),
  }
  const excludeIds = new Set(store.selectedNodes.map(item => item.id))
  const snapOptions: SnapOptions = {
    threshold: snapThresholdMm(zoom),
    gridSize: store.settings.gridSize,
    snapGrid: store.settings.snapToGrid,
    snapGuides: store.settings.snapToGuides,
    snapElements: store.settings.snapToElements,
  }

  startPointerDrag({
    target,
    pointerId: event.pointerId,
    tag: 'resize',
    startPoint: startMouse,
    startClient: { x: event.clientX, y: event.clientY },
    threshold: 1,
    onMove(session) {
      const mouse = pagePointFromEvent(session, layoutOffset, zoom)
      let nextBounds = resizeRectByHandle(startBounds, 0, handle, mouse, session.startPoint, { minSize: 2 })
      // 包围盒恒为轴对齐：被拖动的边参与吸附，吸附后锚点仍保持不动
      const snapped = applyEdgeSnapToRect(nextBounds, dirs, page, excludeIds, snapOptions, 2)
      nextBounds = snapped.rect
      const sx = nextBounds.width / startBounds.width
      const sy = nextBounds.height / startBounds.height
      for (const box of startBoxes) {
        const scaled = scaleRectAboutAnchor(box.rect, anchor, sx, sy)
        store.updateNode(box.node.id, scaled)
      }
      store.snapLines = { pageId: page.id, h: snapped.hLines, v: snapped.vLines }
    },
    onEnd(_session, moved) {
      store.snapLines = { pageId: '', h: [], v: [] }
      if (moved) {
        store.pushHistory()
      }
    },
  })
}

export function beginRotateDrag(event: PointerEvent, nodeId: string, page: PageNode): void {
  const store = useEditorStore()
  const found = store.getNodeById(nodeId)
  if (!found || found.node.locked) {
    return
  }
  const node = found.node
  const target = event.currentTarget as HTMLElement
  const layout = store.pageLayouts.find(item => item.page.id === page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.zoom
  const startMouse = pagePointFromClient(event.clientX, event.clientY, layoutOffset, zoom)
  const center: Point = { x: node.x + node.width / 2, y: node.y + node.height / 2 }
  const startAngle = Math.atan2(startMouse.y - center.y, startMouse.x - center.x)
  const startRotation = node.rotation

  startPointerDrag({
    target,
    pointerId: event.pointerId,
    tag: 'rotate',
    startPoint: startMouse,
    startClient: { x: event.clientX, y: event.clientY },
    threshold: 1,
    onMove(session) {
      const mouse = pagePointFromEvent(session, layoutOffset, zoom)
      const angle = Math.atan2(mouse.y - center.y, mouse.x - center.x)
      let deg = startRotation + ((angle - startAngle) * 180) / Math.PI
      if (event.shiftKey) {
        deg = Math.round(deg / 15) * 15
      }
      store.updateNode(node.id, { rotation: round(normalizeDegrees(deg), 1) })
    },
    onEnd(_session, moved) {
      if (moved) {
        store.pushHistory()
      }
    },
  })
}

function unionOfBoxes(rects: Rect[]): Rect | null {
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
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

const HANDLE_DIR_BY_ID: Record<HandleId, { u: number, v: number }> = {
  nw: { u: -1, v: -1 },
  n: { u: 0, v: -1 },
  ne: { u: 1, v: -1 },
  e: { u: 1, v: 0 },
  se: { u: 1, v: 1 },
  s: { u: 0, v: 1 },
  sw: { u: -1, v: 1 },
  w: { u: -1, v: 0 },
}
