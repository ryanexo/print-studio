/**
 * 缩放与旋转交互：策略负责几何计算，会话负责坐标换算、状态更新和历史提交。
 */

import type { HandleId, Point } from '@/core/geometry'
import type { DragSession } from '@/core/pointer-drag'
import type { PageNode } from '@/core/types'
import type { EditorStore } from '@/designer/stores/editor-store'

import { normalizeDegrees } from '@/core/geometry'
import { round } from '@/core/units'
import { getEditorElements } from '@/designer/services/editor-resources'
import { getStageService } from '@/designer/services/stage-service'

import { createGeometryUpdater } from './geometry-update'
import { startStagePointerDrag } from './pointer-drag'
import { createResizeStrategy } from './resize-strategies'
import { snapThresholdMm } from './snap'

function pagePointFromEvent(
  session: DragSession,
  store: EditorStore,
  layoutOffset: Point,
  zoom: number,
): Point {
  return pagePointFromClient(
    store,
    session.event.clientX,
    session.event.clientY,
    layoutOffset,
    zoom,
  )
}

function pagePointFromClient(
  store: EditorStore,
  clientX: number,
  clientY: number,
  layoutOffset: Point,
  zoom: number,
): Point {
  const content = getStageService(store).contentMmFromClient(
    clientX,
    clientY,
    zoom,
  )
  return { x: content.x - layoutOffset.x, y: content.y - layoutOffset.y }
}

export function beginResizeDrag(
  store: EditorStore,
  event: PointerEvent,
  handle: HandleId,
  page: PageNode,
): void {
  const displayPage = store.canvas.getPage(page.id) ?? page
  const displayed = new Map(displayPage.elements.map((node) => [node.id, node]))
  const nodes = store.selection.unlockedNodes.map((node) => {
    return displayed.get(node.id) ?? node
  })
  const layout = store.view.getLayout(page.id)
  if (nodes.length === 0 || !layout) {
    return
  }

  const zoom = store.view.zoom
  const layoutOffset = { x: layout.x, y: layout.y }
  const resize = createResizeStrategy(nodes, {
    elements: getEditorElements(store),
    excludeIds: new Set(store.selection.ids),
    handle,
    keepRatio: event.shiftKey,
    page: displayPage,
    snap: {
      gridSize: store.view.settings.gridSize,
      snapElements: store.view.settings.snapToElements,
      snapGrid: store.view.settings.snapToGrid,
      snapGuides: store.view.settings.snapToGuides,
      snapMargins: store.view.settings.snapToMargins,
      get threshold() {
        return snapThresholdMm(store.view.zoom)
      },
    },
  })
  if (!resize) {
    return
  }
  const updateGeometry = createGeometryUpdater(store, page)

  startStagePointerDrag(store, {
    onEnd(_session, moved) {
      store.view.setSnapLines({ h: [], pageId: '', v: [] })
      if (moved) {
        store.history.commit()
      }
    },
    onMove(session) {
      const mouse = pagePointFromEvent(
        session,
        store,
        layoutOffset,
        store.view.zoom,
      )
      const result = resize(mouse, session.startPoint, session.event.shiftKey)
      const corrections = updateGeometry(result.patches)
      const corrected = corrections.some((entry) =>
        result.patches.some((patch) => patch.id === entry.id),
      )
      store.view.setSnapLines({
        h: corrected ? [] : result.hLines,
        pageId: page.id,
        v: corrected ? [] : result.vLines,
      })
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: pagePointFromClient(
      store,
      event.clientX,
      event.clientY,
      layoutOffset,
      zoom,
    ),
    tag: 'resize',
    target: event.currentTarget as HTMLElement,
    threshold: 1,
  })
}

export function beginRotateDrag(
  store: EditorStore,
  event: PointerEvent,
  nodeId: string,
  page: PageNode,
): void {
  const found = store.element.find(nodeId)
  if (!found || found.node.locked) {
    return
  }
  const node =
    store.canvas
      .getPage(page.id)
      ?.elements.find((item) => item.id === nodeId) ?? found.node
  const target = event.currentTarget as HTMLElement
  const layout = store.view.getLayout(page.id)
  if (!layout) {
    return
  }

  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.view.zoom
  const startMouse = pagePointFromClient(
    store,
    event.clientX,
    event.clientY,
    layoutOffset,
    zoom,
  )
  const center: Point = {
    x: node.x + node.width / 2,
    y: node.y + node.height / 2,
  }
  const startAngle = Math.atan2(
    startMouse.y - center.y,
    startMouse.x - center.x,
  )
  const startRotation = node.rotation
  const updateGeometry = createGeometryUpdater(store, page)

  startStagePointerDrag(store, {
    onEnd(_session, moved) {
      if (moved) {
        store.history.commit()
      }
    },
    onMove(session) {
      const mouse = pagePointFromEvent(
        session,
        store,
        layoutOffset,
        store.view.zoom,
      )
      const angle = Math.atan2(mouse.y - center.y, mouse.x - center.x)
      let degrees = startRotation + ((angle - startAngle) * 180) / Math.PI
      if (event.shiftKey) {
        degrees = Math.round(degrees / 15) * 15
      }
      updateGeometry([
        {
          id: node.id,
          patch: { rotation: round(normalizeDegrees(degrees), 1) },
        },
      ])
    },
    pointerId: event.pointerId,
    startClient: { x: event.clientX, y: event.clientY },
    startPoint: startMouse,
    tag: 'rotate',
    target,
    threshold: 1,
  })
}
