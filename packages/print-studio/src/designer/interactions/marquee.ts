/**
 * 框选（选框）交互：空白处拖出矩形，选中与之相交的元素。
 * 按住 Shift 为追加选择；选择框实时渲染、命中元素实时高亮。
 */

import type { Point } from '../../core/geometry'
import type { DragSession } from '../../core/pointer-drag'
import type { PageNode } from '../../core/types'
import type { EditorStore } from '../stores/editor-store'

import { globalToLocal } from '../../core/coordinate-space'
import {
  isPointNode,
  pathIntersectsRect,
  rectContainsPoint,
  rectsIntersect,
  rotatedAabb,
} from '../../core/geometry'
import { clamp } from '../../core/units'
import { getStageService } from '../services/stage-service'
import { startStagePointerDrag } from './pointer-drag'

function findPageAtPoint(
  store: EditorStore,
  point: Point,
): PageNode | undefined {
  const layout = [...store.view.pageLayouts].reverse().find((layout) => {
    return rectContainsPoint(
      {
        height: layout.page.height,
        width: layout.page.width,
        x: layout.x,
        y: layout.y,
      },
      point,
    )
  })

  return layout?.page
}

export function beginMarqueeDrag(
  store: EditorStore,
  event: PointerEvent,
  page?: PageNode,
): void {
  const additive = event.shiftKey
  if (!additive) {
    store.selection.clear()
  }

  const baseline = additive ? [...store.selection.targetIds] : []
  const target = event.currentTarget as HTMLElement
  const zoom = store.view.zoom
  const start = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    zoom,
  )
  let selectionPage = page
  let startPoint: Point | undefined
  const selectableIds = new Set<string>()

  startStagePointerDrag(store, {
    onEnd(_session, moved) {
      store.view.setMarquee(null)
      if (!moved && !additive) {
        store.selection.clear()
      }

      if (selectionPage) {
        if (selectionPage.id !== store.scope.active.id) {
          store.scope.activate(selectionPage.id)
        }
      }
    },
    onMove(session: DragSession) {
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      // 页面外按下时，首次进入的页面接管本次框选，之后不再切换页面。
      if (!selectionPage) {
        selectionPage = findPageAtPoint(store, current)
      }

      if (!selectionPage) {
        return
      }

      const origin = store.view.originOf(selectionPage.id)
      if (!origin) {
        return
      }

      if (!startPoint) {
        store.scope.activate(selectionPage.id)
        const localStart = globalToLocal(origin, start)
        startPoint = {
          x: clamp(localStart.x, 0, selectionPage.width),
          y: clamp(localStart.y, 0, selectionPage.height),
        }
        for (const node of store.element.getByPage(selectionPage.id, {
          locked: false,
          visible: true,
        })) {
          selectableIds.add(node.id)
        }
      }

      const localCurrent = globalToLocal(origin, current)
      const cx = clamp(localCurrent.x, 0, selectionPage.width)
      const cy = clamp(localCurrent.y, 0, selectionPage.height)
      const rect = {
        height: Math.abs(cy - startPoint.y),
        width: Math.abs(cx - startPoint.x),
        x: Math.min(startPoint.x, cx),
        y: Math.min(startPoint.y, cy),
      }
      store.view.setMarquee({ pageId: selectionPage.id, rect })
      const hitIds = (
        store.canvas.getPage(selectionPage.id) ?? selectionPage
      ).elements
        .filter((node) => {
          if (
            !selectableIds.has(node.id) ||
            node.locked ||
            !node.visible ||
            (store.elementGroup.isolatedIds &&
              !store.elementGroup.isolatedIds.has(node.id))
          ) {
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
      const ids = [...new Set([...baseline, ...hitIds])]
      if (store.selection.groups.some((group) => baseline.includes(group.id))) {
        store.selection.setTargets(ids)
      } else {
        store.selection.set(ids)
      }
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: start,
    tag: 'marquee',
    target,
    threshold: 3,
  })
}
