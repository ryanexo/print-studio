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
import type { DragSession, PointerDragOptions } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'
import type { EditorContext } from '@/designer/context/editor-context'
import type { EditorStore } from '@/designer/stores/editor-store'

import { globalToLocal } from '@/core/coordinate-space'
import {
  alignPointToAxis,
  constrainPointToAngle,
  pointsNodePatch,
} from '@/core/geometry'
import { clamp, round } from '@/core/units'
import { getEditorElements } from '@/designer/services/editor-resources'
import { getStageService } from '@/designer/services/stage-service'
import { finishElementCreation } from '@/designer/tools'

import { startStagePointerDrag } from './pointer-drag'
import { computePointSnap, snapThresholdMm } from './snap'

function createCreationSnap(store: EditorStore, page: PageNode) {
  const excludeIds = new Set<string>()

  function snapPoint(point: Point) {
    return computePointSnap(
      point,
      store.canvas.getPage(page.id) ?? page,
      excludeIds,
      {
        elements: getEditorElements(store),
        gridSize: store.view.settings.gridSize,
        snapElements: store.view.settings.snapToElements,
        snapGrid: store.view.settings.snapToGrid,
        snapGuides: store.view.settings.snapToGuides,
        snapMargins: store.view.settings.snapToMargins,
        threshold: snapThresholdMm(store.view.zoom),
      },
    )
  }

  function snapEnd(point: Point): Point {
    const snapped = snapPoint(point)
    const end = {
      x: clamp(snapped.x, 0, page.width),
      y: clamp(snapped.y, 0, page.height),
    }

    store.view.setSnapLines({
      h: end.y === snapped.y ? snapped.hLines : [],
      pageId: page.id,
      v: end.x === snapped.x ? snapped.vLines : [],
    })

    return end
  }

  function clearSnapLines(): void {
    store.view.setSnapLines({ h: [], pageId: '', v: [] })
  }

  return { clearSnapLines, snapEnd, snapPoint }
}

export function beginCreateDrag(
  store: EditorStore,
  event: PointerEvent,
  type: string,
  page: PageNode,
  ctx: Pick<EditorContext, 'elements' | 'events'>,
): void {
  const elements = ctx.elements
  const definition = elements.getCreatable(type)
  if (!definition) {
    return
  }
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
  const { clearSnapLines, snapEnd, snapPoint } = createCreationSnap(store, page)
  const snappedStart = snapPoint({
    x: clamp(toLocal(start).x, 0, page.width),
    y: clamp(toLocal(start).y, 0, page.height),
  })
  const startX = clamp(snappedStart.x, 0, page.width)
  const startY = clamp(snappedStart.y, 0, page.height)
  const startPoint: Point = { x: startX, y: startY }

  let cancelled = false
  let unsubscribe: () => void = () => {}

  function cancelCreation(): void {
    cancelled = true
    unsubscribe()
    clearSnapLines()
    store.element.cancelDraft()
  }

  function startCreationDrag(options: PointerDragOptions): void {
    const drag = startStagePointerDrag(store, options)
    function checkAvailability(): void {
      if (!elements.getCreatable(type)) {
        cancelled = true
        drag.cancel()
      }
    }
    unsubscribe = ctx.events.on('elements:changed', checkAvailability)
    checkAvailability()
  }

  // ---- 点驱动元素：两点式创建 ----
  const pointCapability = definition.pointBased
  if (pointCapability) {
    const applyPointDraft = (points: Point[]) => {
      if (!store.element.draftElement) {
        store.element.setDraft(store.element.createToolElement(type), page.id)
      }
      const draft = store.element.draftElement
      if (draft) {
        store.element.updateDraft(pointsNodePatch(draft, points))
      }
    }

    startCreationDrag({
      onCancel: cancelCreation,
      onEnd(_session, moved) {
        unsubscribe()
        if (cancelled) {
          return
        }
        clearSnapLines()
        if (!moved) {
          if (!store.view.settings.clickToCreate) {
            return
          }

          // 单击：默认长度的水平线，起点为点击处
          const end = { x: startX + definition.defaultSize.width, y: startY }
          applyPointDraft(pointCapability.createPoints(startPoint, end))
        }
        const node = store.element.commitDraft()
        if (node) {
          finishElementCreation(store, type)
        }
      },
      onMove(session: DragSession) {
        if (cancelled) {
          return
        }
        const current = getStageService(store).contentMmFromClient(
          session.event.clientX,
          session.event.clientY,
          store.view.zoom,
        )
        let end: Point = {
          x: clamp(toLocal(current).x, 0, page.width),
          y: clamp(toLocal(current).y, 0, page.height),
        }
        end = snapEnd(end)
        if (session.event.shiftKey) {
          end = constrainPointToAngle(startPoint, end, 45)
        } else {
          // 无 Shift 时按容差吸附水平 / 竖直意图，保证横向拖动生成与单击创建一致的水平线
          end = alignPointToAxis(
            startPoint,
            end,
            snapThresholdMm(store.view.zoom),
          )
        }
        store.view.setSnapLines({
          h: store.view.snapLines.h.filter((position) => position === end.y),
          pageId: page.id,
          v: store.view.snapLines.v.filter((position) => position === end.x),
        })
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
      const draft = store.element.createToolElement(type)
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

  startCreationDrag({
    onCancel: cancelCreation,
    onEnd(_session, moved) {
      unsubscribe()
      if (cancelled) {
        return
      }
      clearSnapLines()
      if (!moved) {
        if (!store.view.settings.clickToCreate) {
          return
        }

        // 单击：默认尺寸，点击点为元素中心
        const draft = store.element.createToolElement(type)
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
      const node = store.element.commitDraft(moved ? startPoint : undefined)
      if (node) {
        finishElementCreation(store, type)
      }
    },
    onMove(session: DragSession) {
      if (cancelled) {
        return
      }
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      const end = snapEnd({
        x: clamp(toLocal(current).x, 0, page.width),
        y: clamp(toLocal(current).y, 0, page.height),
      })
      applyDraft(
        Math.min(startX, end.x),
        Math.min(startY, end.y),
        Math.abs(end.x - startX),
        Math.abs(end.y - startY),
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
