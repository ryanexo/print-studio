/**
 * 框选（选框）交互：空白处拖出矩形，选中与之相交的元素。
 * 按住 Shift 为追加选择；选择框实时渲染、命中元素实时高亮。
 */

import type { Point } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'
import type { EditorStore } from '@/designer/stores/editor-store'

import { globalToLocal } from '@/core/coordinate-space'
import {
  isPointNode,
  pathIntersectsRect,
  rectsIntersect,
  rotatedAabb,
} from '@/core/geometry'
import { clamp } from '@/core/units'
import { getStageService } from '@/designer/services/stage-service'

import { startStagePointerDrag } from './pointer-drag'

export function beginMarqueeDrag(
  store: EditorStore,
  event: PointerEvent,
  page: PageNode,
): void {
  const additive = event.shiftKey
  if (!additive) {
    store.selection.clear()
  }
  const baseline = additive ? [...store.selection.ids] : []
  const target = event.currentTarget as HTMLElement
  const origin = store.view.originOf(page.id)
  if (!origin) {
    return
  }
  const toLocal = (point: Point): Point => {
    return globalToLocal(origin, point)
  }
  const zoom = store.view.zoom
  const start = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    zoom,
  )
  const startPoint = {
    x: clamp(toLocal(start).x, 0, page.width),
    y: clamp(toLocal(start).y, 0, page.height),
  }

  const selectableIds = new Set(
    store.element
      .getByPage(page.id, { locked: false, visible: true })
      .map((node) => node.id),
  )

  startStagePointerDrag(store, {
    onEnd(_session, moved) {
      store.view.setMarquee(null)
      if (!moved && !additive) {
        store.selection.clear()
      }
      store.scope.activate(page.id)
    },
    onMove(session: DragSession) {
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      const cx = clamp(toLocal(current).x, 0, page.width)
      const cy = clamp(toLocal(current).y, 0, page.height)
      const rect = {
        height: Math.abs(cy - startPoint.y),
        width: Math.abs(cx - startPoint.x),
        x: Math.min(startPoint.x, cx),
        y: Math.min(startPoint.y, cy),
      }
      store.view.setMarquee({ pageId: page.id, rect })
      const hitIds = (store.canvas.getPage(page.id) ?? page).elements
        .filter((node) => {
          if (!selectableIds.has(node.id)) {
            return false
          }
          // 点驱动元素（线）按图形本体命中：折线与选框相交即可，擦边即选中
          if (isPointNode(node)) {
            return pathIntersectsRect(node.points, rect)
          }
          const aabb = rotatedAabb(
            { height: node.height, width: node.width, x: node.x, y: node.y },
            node.rotation,
          )
          return rectsIntersect(rect, aabb)
        })
        .map((node) => node.id)
      store.selection.set(
        additive ? [...new Set([...baseline, ...hitIds])] : hitIds,
      )
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: start,
    tag: 'marquee',
    target,
    threshold: 3,
  })
}
