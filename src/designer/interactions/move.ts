/**
 * 拖拽移动交互：整体移动所有选中元素，带三级吸附与提示线。
 * 移动期间 transient 更新（不进历史），结束统一提交一次历史。
 */

import type { Rect } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'

import {
  nodeGeometrySnapshot,
  rotatedAabb,
  translateNodePatch,
  unionRects,
} from '@/core/geometry'
import { startPointerDrag } from '@/core/pointer-drag'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { useEditorStore } from '@/designer/stores/editor-store'

import { computeSnap, snapThresholdMm } from './snap'

export function beginMoveDrag(
  event: PointerEvent,
  nodeId: string,
  page: PageNode,
): void {
  const store = useEditorStore()
  const additive = event.shiftKey
  const alreadySelected = store.selectionIds.includes(nodeId)

  if (!alreadySelected) {
    store.selectIds([nodeId], additive && store.selectionIds.length > 0)
  }

  const target = event.currentTarget as HTMLElement
  const startContent = contentMmFromClient(
    event.clientX,
    event.clientY,
    store.zoom,
  )
  const startNodes = store.selectedNodes
    .filter((node) => !node.locked)
    .map((node) => ({ geometry: nodeGeometrySnapshot(node), id: node.id }))
  if (startNodes.length === 0) {
    return
  }
  const startBounds = unionRects(
    startNodes.map((startNode) =>
      rotatedAabb(
        {
          height: startNode.geometry.height,
          width: startNode.geometry.width,
          x: startNode.geometry.x,
          y: startNode.geometry.y,
        },
        startNode.geometry.rotation,
      ),
    ),
  )
  if (!startBounds) {
    return
  }
  const thresholdMm = snapThresholdMm(store.zoom)
  const excludeIds = new Set(startNodes.map((node) => node.id))

  startPointerDrag({
    onEnd(_session, moved) {
      store.snapLines = { h: [], pageId: '', v: [] }
      if (moved) {
        store.pushHistory()
      }
    },
    onMove(session: DragSession) {
      const current = contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.zoom,
      )
      const rawDx = current.x - session.startPoint.x
      const rawDy = current.y - session.startPoint.y
      const bounds: Rect = {
        height: startBounds.height,
        width: startBounds.width,
        x: startBounds.x + rawDx,
        y: startBounds.y + rawDy,
      }
      const snap = computeSnap(bounds, page, excludeIds, {
        gridSize: store.settings.gridSize,
        snapElements: store.settings.snapToElements,
        snapGrid: store.settings.snapToGrid,
        snapGuides: store.settings.snapToGuides,
        threshold: thresholdMm,
      })
      const dx = rawDx + snap.dx
      const dy = rawDy + snap.dy
      for (const startNode of startNodes) {
        // translateNodePatch：点驱动元素连带平移顶点，普通元素平移定界框
        store.updateNode(
          startNode.id,
          translateNodePatch(startNode.geometry, dx, dy),
        )
      }
      store.snapLines = { h: snap.hLines, pageId: page.id, v: snap.vLines }
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startContent,
    tag: 'move',
    target,
    threshold: 2,
  })
}
