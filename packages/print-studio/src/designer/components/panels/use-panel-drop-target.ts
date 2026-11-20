import { ref } from 'vue'

import type { PanelDropTarget } from '@/designer/stores/types'

export interface DropPreview {
  height: number
  insertion: boolean
  left: number
  top: number
  width: number
}

function resolveColumnDrop(
  column: HTMLElement,
  element: Element,
  x: number,
  y: number,
): { preview: DropPreview; target: PanelDropTarget } {
  const rect = column.getBoundingClientRect()
  const columnId = column.dataset.dockColumn
  const group = element.closest<HTMLElement>('[data-dock-group]')
  const edgeWidth = Math.min(18, rect.width / 4)
  if (x - rect.left < edgeWidth || rect.right - x < edgeWidth || !group) {
    const placement = x < rect.left + rect.width / 2 ? 'left' : 'right'
    return {
      preview: {
        height: rect.height,
        insertion: true,
        left: placement === 'left' ? rect.left : rect.right - 4,
        top: rect.top,
        width: 4,
      },
      target: { columnId, placement },
    }
  }

  const tab = element.closest<HTMLElement>('[data-dock-tab]')
  const header = element.closest<HTMLElement>('.panel-group__header')
  const groupRect = group.getBoundingClientRect()
  const topDistance = y - groupRect.top
  const topDropZone = Math.min(42, groupRect.height / 2)
  const collapsed = column.classList.contains('panel-column--collapsed')
  const isTopEdge = !collapsed && topDistance < Math.min(8, topDropZone)
  let placement: PanelDropTarget['placement'] = 'tab'
  if (isTopEdge || (!tab && !header && topDistance < topDropZone)) {
    placement = 'top'
  } else if (!tab && groupRect.bottom - y < 42) {
    placement = 'bottom'
  }

  const preview: DropPreview = {
    height: groupRect.height,
    insertion: false,
    left: groupRect.left,
    top: groupRect.top,
    width: groupRect.width,
  }
  if (placement === 'top' || placement === 'bottom') {
    preview.height = 4
    preview.top = placement === 'top' ? groupRect.top : groupRect.bottom - 4
    preview.insertion = true
  } else if (tab) {
    const tabRect = tab.getBoundingClientRect()
    preview.left = tabRect.left
    preview.top = tabRect.top
    preview.width = collapsed ? tabRect.width : 4
    preview.height = collapsed ? 4 : tabRect.height
    preview.insertion = true
  }

  return {
    preview,
    target: {
      columnId,
      groupId: group.dataset.dockGroup,
      panelId: tab?.dataset.dockTab,
      placement,
    },
  }
}

export function usePanelDropTarget(
  getDraggedColumnId: () => string | undefined,
) {
  const preview = ref<DropPreview | null>(null)

  function resolveTarget(
    x: number,
    y: number,
    left: number,
    top: number,
  ): PanelDropTarget {
    const hit = document.elementFromPoint(x, y)
    const column = hit?.closest<HTMLElement>('[data-dock-column]')
    const isDraggedColumn = column?.dataset.dockColumn === getDraggedColumnId()
    const element = isDraggedColumn ? null : hit
    if (column && element) {
      const result = resolveColumnDrop(column, element, x, y)
      preview.value = result.preview
      return result.target
    }

    const workspace = element?.closest<HTMLElement>('[data-panel-workspace]')
    const dockRect = workspace?.getBoundingClientRect()
    if (dockRect && x >= dockRect.right - 30) {
      preview.value = {
        height: dockRect.height,
        insertion: true,
        left: dockRect.right - 4,
        top: dockRect.top,
        width: 4,
      }
      return { placement: 'after' }
    }

    preview.value = null
    return { placement: 'float', x: left, y: top }
  }

  return { preview, resolveTarget }
}
