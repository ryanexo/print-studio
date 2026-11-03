/**
 * 拖拽移动交互：整体移动所有选中元素，带三级吸附与提示线。
 * 移动期间 transient 更新（不进历史），结束统一提交一次历史。
 */

import type { Rect } from '@/core/geometry'
import { rotatedAabb, unionRects } from '@/core/geometry'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { startPointerDrag, type DragSession } from '@/core/pointer-drag'
import { round } from '@/core/units'
import type { PageNode } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computeSnap, snapThresholdMm } from './snap'

export function beginMoveDrag(event: PointerEvent, nodeId: string, page: PageNode): void {
  const store = useEditorStore()
  const additive = event.shiftKey
  const alreadySelected = store.selectionIds.includes(nodeId)

  if (!alreadySelected) {
    store.selectIds([nodeId], additive && store.selectionIds.length > 0)
  }

  const target = event.currentTarget as HTMLElement
  const startContent = contentMmFromClient(event.clientX, event.clientY, store.zoom)
  const startNodes = store.selectedNodes
    .filter(node => !node.locked)
    .map(node => ({ id: node.id, x: node.x, y: node.y }))
  if (startNodes.length === 0) {
    return
  }
  const startBounds = unionRects(startNodes.map(node => {
    const found = store.getNodeById(node.id)
    if (!found) {
      return { x: node.x, y: node.y, width: 0, height: 0 }
    }
    return rotatedAabb({ x: node.x, y: node.y, width: found.node.width, height: found.node.height }, found.node.rotation)
  }))
  if (!startBounds) {
    return
  }
  const thresholdMm = snapThresholdMm(store.zoom)
  const excludeIds = new Set(startNodes.map(node => node.id))

  startPointerDrag({
    target,
    pointerId: event.pointerId,
    tag: 'move',
    startPoint: startContent,
    startClient: { x: event.clientX, y: event.clientY },
    threshold: 2,
    onMove(session: DragSession) {
      const current = contentMmFromClient(session.event.clientX, session.event.clientY, store.zoom)
      const rawDx = current.x - session.startPoint.x
      const rawDy = current.y - session.startPoint.y
      const bounds: Rect = {
        x: startBounds.x + rawDx,
        y: startBounds.y + rawDy,
        width: startBounds.width,
        height: startBounds.height,
      }
      const snap = computeSnap(bounds, page, excludeIds, {
        threshold: thresholdMm,
        gridSize: store.settings.gridSize,
        snapGrid: store.settings.snapToGrid,
        snapGuides: store.settings.snapToGuides,
        snapElements: store.settings.snapToElements,
      })
      const dx = rawDx + snap.dx
      const dy = rawDy + snap.dy
      for (const startNode of startNodes) {
        store.updateNode(startNode.id, { x: round(startNode.x + dx), y: round(startNode.y + dy) })
      }
      store.snapLines = { pageId: page.id, h: snap.hLines, v: snap.vLines }
    },
    onEnd(_session, moved) {
      store.snapLines = { pageId: '', h: [], v: [] }
      if (moved) {
        store.pushHistory()
      }
    },
  })
}
