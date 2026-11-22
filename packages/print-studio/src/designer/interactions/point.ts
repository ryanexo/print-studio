/**
 * 点驱动元素的顶点拖拽交互（线端点 / 未来钢笔锚点）：
 * 拖动 node.points 中的某个顶点，Shift 约束到相对另一端的 45° 倍数方向，
 * 三级点吸附（元素边/中心、参考线、网格）与提示线复用 snap 体系。
 * 拖拽期间 transient 更新（不进历史），结束统一提交一次历史。
 */

import type { Point } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'
import type { EditorStore } from '@/designer/stores/editor-store'

import { globalToLocal } from '@/core/coordinate-space'
import { constrainPointToAngle, pointsNodePatch } from '@/core/geometry'
import { getEditorElements } from '@/designer/services/editor-resources'
import { getStageService } from '@/designer/services/stage-service'

import type { SnapOptions } from './snap'

import { createGeometryUpdater } from './geometry-update'
import { startStagePointerDrag } from './pointer-drag'
import { computePointSnap, snapThresholdMm } from './snap'

export function beginPointDrag(
  store: EditorStore,
  event: PointerEvent,
  nodeId: string,
  pointIndex: number,
  page: PageNode,
): void {
  const found = store.element.find(nodeId)
  const startPoints = found?.node.points
  if (!found || found.node.locked || !startPoints) {
    return
  }
  const node = found.node
  const target = event.currentTarget as HTMLElement
  const origin = store.view.originOf(page.id)
  if (!origin) {
    return
  }
  const zoom = store.view.zoom
  const startContent = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    zoom,
  )
  const startSnapshot = startPoints.map((point) => {
    return { x: point.x, y: point.y }
  })
  const updateGeometry = createGeometryUpdater(store, page)
  // 约束参照点：被拖顶点的相对端（两点线即另一端）
  const anchor =
    startSnapshot[pointIndex === 0 ? 1 : 0] ?? startSnapshot[pointIndex]
  const excludeIds = new Set([nodeId])
  const snapOptions: SnapOptions = {
    elements: getEditorElements(store),
    gridSize: store.view.settings.gridSize,
    snapElements: store.view.settings.snapToElements,
    snapGrid: store.view.settings.snapToGrid,
    snapGuides: store.view.settings.snapToGuides,
    snapMargins: store.view.settings.snapToMargins,
    get threshold() {
      return snapThresholdMm(store.view.zoom)
    },
  }

  /** 由原始点集 + 顶点新位置生成点集（保持其余顶点不动） */
  const withMovedPoint = (moved: Point): Point[] => {
    return startSnapshot.map((point, index) =>
      index === pointIndex ? moved : point,
    )
  }

  startStagePointerDrag(store, {
    onEnd(_session, movedFlag) {
      store.view.setSnapLines({ h: [], pageId: '', v: [] })
      if (movedFlag) {
        store.history.commit()
      }
    },
    onMove(session: DragSession) {
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      let moved = globalToLocal(origin, current)
      if (event.shiftKey && anchor) {
        moved = constrainPointToAngle(anchor, moved, 45)
      }
      const snapped = computePointSnap(
        moved,
        store.canvas.getPage(page.id) ?? page,
        excludeIds,
        snapOptions,
      )
      const corrections = updateGeometry([
        { id: nodeId, patch: pointsNodePatch(node, withMovedPoint(snapped)) },
      ])
      const corrected = corrections.some((entry) => entry.id === nodeId)
      store.view.setSnapLines({
        h: corrected ? [] : snapped.hLines,
        pageId: page.id,
        v: corrected ? [] : snapped.vLines,
      })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startContent,
    tag: 'point-drag',
    target,
    threshold: 1,
  })
}
