/**
 * 拖拽移动交互：整体移动所有选中元素，带三级吸附与提示线。
 * 移动期间 transient 更新（不进历史），结束统一提交一次历史。
 */

import type { Rect } from '../../core/geometry'
import type { DragSession } from '../../core/pointer-drag'
import type { PageNode } from '../../core/types'
import type { EditorStore } from '../stores/editor-store'

import { nodeGeometrySnapshot, translateNodePatch } from '../../core/geometry'
import { getLayoutBounds } from '../../core/layout-bounds'
import { getEditorElements } from '../services/editor-resources'
import { getStageService } from '../services/stage-service'
import { createGeometryUpdater } from './geometry-update'
import { startStagePointerDrag } from './pointer-drag'
import { computeSnap, snapThresholdMm } from './snap'

/**
 * 启动选中元素的移动交互。
 * @param store - 编辑器状态。
 * @param event - 发起移动的指针按下事件。
 * @param nodeId - 指针命中的元素标识。
 * @param page - 元素所属页面。
 * @param options - 点击行为选项。`selectOnClick` 控制已选元素的点击选区操作；
 * `onClick` 在指针抬起且未达到拖动阈值时调用。
 */
export function beginMoveDrag(
  store: EditorStore,
  event: PointerEvent,
  nodeId: string,
  page: PageNode,
  options: {
    onClick?: () => void
    selectOnClick?: boolean
  } = {},
): void {
  const additive = event.shiftKey
  const alreadySelected =
    options.selectOnClick === false
      ? store.selection.has(nodeId)
      : store.selection.targetIds.includes(nodeId)
  // 点按组内成员选元素；在已选组上拖动时保留整组移动。
  const selectedThroughGroup =
    options.selectOnClick !== false &&
    !alreadySelected &&
    !additive &&
    store.selection.has(nodeId)
  const selectOnClick = options.selectOnClick !== false && alreadySelected
  const shouldSetKeyObject =
    selectOnClick &&
    !additive &&
    !event.altKey &&
    store.selection.units.length > 1

  if (!alreadySelected && !selectedThroughGroup) {
    store.selection.set([nodeId], additive)
  }

  const target = event.currentTarget as HTMLElement
  const startContent = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  const selected = store.selection.unlockedNodes
  let startNodes = selected.map((node) => {
    return { geometry: nodeGeometrySnapshot(node), id: node.id }
  })
  if (startNodes.length === 0) {
    return
  }
  const originalNodes = startNodes
  const elements = getEditorElements(store)
  const originalIds = originalNodes.map((node) => node.id)
  const originalTargets = [...store.selection.targetIds]
  const displayed = new Map(
    (store.canvas.getPage(page.id) ?? page).elements.map((node) => [
      node.id,
      node,
    ]),
  )
  let duplicateIds: string[] = []
  const startBounds = getLayoutBounds(
    selected.map((node) => displayed.get(node.id) ?? node),
    elements,
  )
  if (!startBounds) {
    return
  }
  const excludeIds = new Set(startNodes.map((node) => node.id))
  let moveAxis: 'x' | 'y' | undefined
  let updateGeometry = createGeometryUpdater(store, page)

  function finishMove(session: DragSession, moved: boolean): void {
    if (duplicateIds.length > 0 && !session.event.altKey) {
      const patches = duplicateIds.flatMap((duplicateId, index) => {
        const duplicate = store.element.get(duplicateId)
        const original = originalNodes[index]
        if (!duplicate || !original) {
          return []
        }
        return [{ id: original.id, patch: nodeGeometrySnapshot(duplicate) }]
      })
      store.element.removeIds(duplicateIds, { transient: true })
      updateGeometry(patches)
      store.selection.setTargets(originalTargets)
    }
    if (moved) {
      store.view.setSnapLines({ h: [], pageId: '', v: [] })
      store.history.commit()
    }
  }

  startStagePointerDrag(store, {
    onCancel: finishMove,
    onEnd(session, moved) {
      finishMove(session, moved)
      if (moved) {
        return
      }
      if (selectedThroughGroup) {
        store.selection.set([nodeId])
      } else if (selectOnClick && additive) {
        store.selection.set([nodeId], true)
      } else if (shouldSetKeyObject) {
        store.selection.setKeyId(nodeId)
        store.view.updateAlignPanel({ target: 'key' })
      }
      options.onClick?.()
    },
    onMove(session, shiftPressed) {
      if (session.event.altKey && duplicateIds.length === 0) {
        updateGeometry(
          originalNodes.map(({ geometry, id }) => {
            return { id, patch: geometry }
          }),
        )
        duplicateIds = store.element.duplicate(originalIds, 0, {
          transient: true,
        })
        startNodes = duplicateIds.flatMap((id, index) => {
          const original = originalNodes[index]
          if (!original) {
            return []
          }
          return [{ geometry: original.geometry, id }]
        })
        for (const id of duplicateIds) {
          excludeIds.add(id)
        }
        updateGeometry = createGeometryUpdater(store, page)
      }
      const current = getStageService(store).contentMmFromClient(
        session.event.clientX,
        session.event.clientY,
        store.view.zoom,
      )
      if (!shiftPressed) {
        moveAxis = undefined
      } else if (!moveAxis) {
        const clientDx = session.event.clientX - event.clientX
        const clientDy = session.event.clientY - event.clientY
        if (clientDx || clientDy) {
          moveAxis = Math.abs(clientDx) >= Math.abs(clientDy) ? 'x' : 'y'
        }
      }
      const rawDx = moveAxis === 'y' ? 0 : current.x - session.startPoint.x
      const rawDy = moveAxis === 'x' ? 0 : current.y - session.startPoint.y
      const bounds: Rect = {
        height: startBounds.height,
        width: startBounds.width,
        x: startBounds.x + rawDx,
        y: startBounds.y + rawDy,
      }
      const snap = computeSnap(
        bounds,
        store.canvas.getPage(page.id) ?? page,
        excludeIds,
        {
          elements,
          gridSize: store.view.settings.gridSize,
          snapElements: store.view.settings.snapToElements,
          snapGrid: store.view.settings.snapToGrid,
          snapGuides: store.view.settings.snapToGuides,
          snapMargins: store.view.settings.snapToMargins,
          threshold: snapThresholdMm(store.view.zoom),
        },
        moveAxis,
      )
      const dx = rawDx + snap.dx
      const dy = rawDy + snap.dy
      updateGeometry(
        startNodes.map((startNode) => {
          return {
            id: startNode.id,
            patch: translateNodePatch(startNode.geometry, dx, dy),
          }
        }),
      )
      const effectivePage = store.canvas.getPage(page.id)
      const effectiveBounds = getLayoutBounds(
        store.selection.unlockedNodes.map((node) => {
          return (
            effectivePage?.elements.find((item) => item.id === node.id) ?? node
          )
        }),
        elements,
      )
      store.view.setSnapLines({
        h:
          effectiveBounds &&
          Math.abs(effectiveBounds.y - (bounds.y + snap.dy)) < 0.02
            ? snap.hLines
            : [],
        pageId: page.id,
        v:
          effectiveBounds &&
          Math.abs(effectiveBounds.x - (bounds.x + snap.dx)) < 0.02
            ? snap.vLines
            : [],
      })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startContent,
    tag: 'move',
    target,
    threshold: 2,
    trackShift: true,
  })
}
