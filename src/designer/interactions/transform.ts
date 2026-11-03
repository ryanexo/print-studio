/**
 * 缩放与旋转交互：
 *  - 单选：resizeRectByHandle 处理带旋转的缩放；旋转手柄围绕元素中心旋转
 *  - 多选：整体包围盒缩放，按锚点线性缩放每个成员（成员保持自身旋转角）
 */

import type { Point, Rect } from '@/core/geometry'
import { resizeRectByHandle, scaleRectAboutAnchor, type HandleId } from '@/core/geometry'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { startPointerDrag } from '@/core/pointer-drag'
import { round } from '@/core/units'
import type { PageNode } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import type { DragSession } from '@/core/pointer-drag'

function pagePointFromEvent(session: DragSession, layoutOffset: Point, zoom: number): Point {
  const content = contentMmFromClient(session.event.clientX, session.event.clientY, zoom)
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

function pagePointFromClient(clientX: number, clientY: number, layoutOffset: Point, zoom: number): Point {
  const content = contentMmFromClient(clientX, clientY, zoom)
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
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
    startPointerDrag({
      target,
      pointerId: event.pointerId,
      tag: 'resize',
      startPoint: startMouse,
      startClient: { x: event.clientX, y: event.clientY },
      threshold: 1,
      onMove(session) {
        const mouse = pagePointFromEvent(session, layoutOffset, zoom)
        const next = resizeRectByHandle(start, node.rotation, handle, mouse, session.startPoint, {
          keepRatio: event.shiftKey,
          minSize: 1,
        })
        store.updateNode(node.id, next)
      },
      onEnd(_session, moved) {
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

  startPointerDrag({
    target,
    pointerId: event.pointerId,
    tag: 'resize',
    startPoint: startMouse,
    startClient: { x: event.clientX, y: event.clientY },
    threshold: 1,
    onMove(session) {
      const mouse = pagePointFromEvent(session, layoutOffset, zoom)
      const nextBounds = resizeRectByHandle(startBounds, 0, handle, mouse, session.startPoint, { minSize: 2 })
      const sx = nextBounds.width / startBounds.width
      const sy = nextBounds.height / startBounds.height
      for (const box of startBoxes) {
        const scaled = scaleRectAboutAnchor(box.rect, anchor, sx, sy)
        store.updateNode(box.node.id, scaled)
      }
    },
    onEnd(_session, moved) {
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
      store.updateNode(node.id, { rotation: round(deg, 1) })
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
