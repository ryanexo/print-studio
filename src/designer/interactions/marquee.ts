/**
 * 框选（选框）交互：空白处拖出矩形，选中与之相交的元素。
 * 按住 Shift 为追加选择；选择框实时渲染、命中元素实时高亮。
 */

import { rectsIntersect, rotatedAabb } from '@/core/geometry'
import { contentMmFromClient } from '@/designer/services/stage-service'
import { startPointerDrag } from '@/core/pointer-drag'
import { clamp } from '@/core/units'
import type { PageNode } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import type { DragSession } from '@/core/pointer-drag'

export function beginMarqueeDrag(event: PointerEvent, page: PageNode): void {
  const store = useEditorStore()
  const additive = event.shiftKey
  if (!additive) {
    store.clearSelection()
  }
  const baseline = additive ? [...store.selectionIds] : []
  const target = event.currentTarget as HTMLElement
  const layout = store.pageLayouts.find(item => item.page.id === page.id)
  if (!layout) {
    return
  }
  const layoutOffset = { x: layout.x, y: layout.y }
  const zoom = store.zoom
  const start = contentMmFromClient(event.clientX, event.clientY, zoom)
  const startPoint = { x: clamp(start.x - layoutOffset.x, 0, page.width), y: clamp(start.y - layoutOffset.y, 0, page.height) }

  const selectableIds = new Set(page.elements.filter(node => node.visible && !node.locked).map(node => node.id))

  startPointerDrag({
    target,
    pointerId: event.pointerId,
    tag: 'marquee',
    startPoint: start,
    startClient: { x: event.clientX, y: event.clientY },
    threshold: 3,
    onMove(session: DragSession) {
      const current = contentMmFromClient(session.event.clientX, session.event.clientY, zoom)
      const cx = clamp(current.x - layoutOffset.x, 0, page.width)
      const cy = clamp(current.y - layoutOffset.y, 0, page.height)
      const rect = {
        x: Math.min(startPoint.x, cx),
        y: Math.min(startPoint.y, cy),
        width: Math.abs(cx - startPoint.x),
        height: Math.abs(cy - startPoint.y),
      }
      store.marquee = { pageId: page.id, rect }
      const hitIds = page.elements
        .filter((node) => {
          if (!selectableIds.has(node.id)) {
            return false
          }
          const aabb = rotatedAabb({ x: node.x, y: node.y, width: node.width, height: node.height }, node.rotation)
          return rectsIntersect(rect, aabb)
        })
        .map(node => node.id)
      store.selectionIds = additive ? [...new Set([...baseline, ...hitIds])] : hitIds
    },
    onEnd(_session, moved) {
      store.marquee = null
      if (!moved && !additive) {
        store.clearSelection()
      }
      store.setActivePage(page.id)
    },
  })
}
