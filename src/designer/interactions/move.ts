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
  const alreadySelected = store.selection.has(nodeId)

  if (!alreadySelected) {
    store.selection.set([nodeId], additive && store.selection.ids.length > 0)
  }

  const target = event.currentTarget as HTMLElement
  const startContent = contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  const startNodes = store.selection.unlockedNodes.map((node) => {
    return { geometry: nodeGeometrySnapshot(node), id: node.id }
  })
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
  const thresholdMm = snapThresholdMm(store.view.zoom)
  const excludeIds = new Set(startNodes.map((node) => node.id))

  startPointerDrag({
    onEnd(_session, moved) {
      store.view.setSnapLines({ h: [], pageId: '', v: [] })
      if (moved) {
        store.history.commit()
      }
    },
    onMove(session: DragSession) {
      const current = contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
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
        gridSize: store.view.settings.gridSize,
        snapElements: store.view.settings.snapToElements,
        snapGrid: store.view.settings.snapToGrid,
        snapGuides: store.view.settings.snapToGuides,
        snapMargins: store.view.settings.snapToMargins,
        threshold: thresholdMm,
      })
      const dx = rawDx + snap.dx
      const dy = rawDy + snap.dy
      for (const startNode of startNodes) {
        // translateNodePatch：点驱动元素连带平移顶点，普通元素平移定界框
        store.element.update(
          startNode.id,
          translateNodePatch(startNode.geometry, dx, dy),
          { transient: true },
        )
      }
      store.view.setSnapLines({
        h: snap.hLines,
        pageId: page.id,
        v: snap.vLines,
      })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startContent,
    tag: 'move',
    target,
    threshold: 2,
  })
}
