/**
 * 创建工具交互：在页面上按下并拖拽 → 按框生成元素；
 * 开启连续放置后，单击（位移过小）→ 以默认尺寸在点击处创建。
 * 拖拽期间使用 store.element.draftElement 实时预览，结束时 commitDraft 转正。
 *
 * 点驱动元素（ElementDefinition.pointBased）走「起点 → 终点」两段式：
 * 拖拽直接定义端点，开启连续放置后单击生成默认长度的水平线。
 * 接近水平 / 竖直的拖动按 4px 容差精确取齐（与单击创建的水平线一致，
 * 避免手抖产生 1mm 级倾斜）；Shift 仍为精确 45° 倍数约束。
 */

import type { Point } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'
import type { EditorStore } from '@/designer/stores/editor-store'

import { createElement } from '@/core/document-model'
import {
  alignPointToAxis,
  constrainPointToAngle,
  pointsNodePatch,
} from '@/core/geometry'
import { startPointerDrag } from '@/core/pointer-drag'
import { clamp, round } from '@/core/units'
import { getEditorElements } from '@/designer/services/editor-resources'
import { getStageService } from '@/designer/services/stage-service'

import { snapThresholdMm } from './snap'

export function beginCreateDrag(
  store: EditorStore,
  event: PointerEvent,
  type: string,
  page: PageNode,
): void {
  const elements = getEditorElements(store)
  const definition = elements.get(type)
  if (!definition) {
    return
  }
  const target = event.currentTarget as HTMLElement
  const layout = store.view.getLayout(page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.view.zoom
  const start = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    zoom,
  )
  const startX = clamp(start.x - layoutOffset.x, 0, page.width)
  const startY = clamp(start.y - layoutOffset.y, 0, page.height)
  const startPoint: Point = { x: startX, y: startY }

  // ---- 点驱动元素：两点式创建 ----
  const pointCapability = definition.pointBased
  if (pointCapability) {
    const applyPointDraft = (points: Point[]) => {
      if (!store.element.draftElement) {
        store.element.setDraft(createElement(type, {}, elements), page.id)
      }
      const draft = store.element.draftElement
      if (draft) {
        store.element.updateDraft(pointsNodePatch(draft, points))
      }
    }

    startPointerDrag({
      onEnd(_session, moved) {
        if (!moved) {
          if (!store.view.settings.clickToCreate) {
            return
          }

          // 单击：默认长度的水平线，起点为点击处
          const end = { x: startX + definition.defaultSize.width, y: startY }
          applyPointDraft(pointCapability.createPoints(startPoint, end))
        }
        store.element.commitDraft()
      },
      onMove(session: DragSession) {
        const current = getStageService(store).contentMmFromClient(
          session.event.clientX,
          session.event.clientY,
          zoom,
        )
        let end: Point = {
          x: clamp(current.x - layoutOffset.x, 0, page.width),
          y: clamp(current.y - layoutOffset.y, 0, page.height),
        }
        if (event.shiftKey) {
          end = constrainPointToAngle(startPoint, end, 45)
        } else {
          // 无 Shift 时按容差吸附水平 / 竖直意图，保证横向拖动生成与单击创建一致的水平线
          end = alignPointToAxis(startPoint, end, snapThresholdMm(zoom))
        }
        applyPointDraft(pointCapability.createPoints(startPoint, end))
      },
      pointerId: event.pointerId,
      startClient: { x: event.clientX, y: event.clientY },
      startPoint: start,
      tag: 'create',
      target,
      threshold: 3,
    })
    return
  }

  // ---- 定界框元素：矩形拖拽创建 ----
  const applyDraft = (x: number, y: number, width: number, height: number) => {
    if (!store.element.draftElement) {
      const draft = createElement(type, {}, elements)
      Object.assign(draft, {
        height: round(Math.max(height, 1)),
        width: round(Math.max(width, 1)),
        x: round(x),
        y: round(y),
      })
      store.element.setDraft(draft, page.id)
      return
    }
    store.element.updateDraft({
      height: round(Math.max(height, 1)),
      width: round(Math.max(width, 1)),
      x: round(x),
      y: round(y),
    })
  }

  startPointerDrag({
    onEnd(_session, moved) {
      if (!moved) {
        if (!store.view.settings.clickToCreate) {
          return
        }

        // 单击：默认尺寸，点击点为元素中心
        const draft = createElement(type, {}, elements)
        draft.x = round(
          clamp(
            startX - draft.width / 2,
            0,
            Math.max(0, page.width - draft.width),
          ),
        )
        draft.y = round(
          clamp(
            startY - draft.height / 2,
            0,
            Math.max(0, page.height - draft.height),
          ),
        )
        store.element.setDraft(draft, page.id)
      }
      store.element.commitDraft()
    },
    onMove(session: DragSession) {
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        zoom,
      )
      const cx = clamp(current.x - layoutOffset.x, 0, page.width)
      const cy = clamp(current.y - layoutOffset.y, 0, page.height)
      applyDraft(
        Math.min(startX, cx),
        Math.min(startY, cy),
        Math.abs(cx - startX),
        Math.abs(cy - startY),
      )
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: start,
    tag: 'create',
    target,
    threshold: 3,
  })
}
