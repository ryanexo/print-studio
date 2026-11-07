import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount, ref } from 'vue'

import type { EditorStore } from '@/designer/stores/editor-store'
import type { PanelDragState, PanelDropTarget } from '@/designer/stores/types'

export function usePanelInteractions(store: EditorStore) {
  const preview = ref<null | {
    height: number
    insertion: boolean
    left: number
    top: number
    width: number
  }>(null)
  let cleanup: (() => void) | null = null
  let suppressClick = false

  function cancel(): void {
    cleanup?.()
    cleanup = null
    preview.value = null
    store.panel.cancelDrag()
  }

  function track(
    event: PointerEvent,
    move: (event: PointerEvent) => void,
    finish: () => void,
  ): void {
    cleanup?.()
    const pointerId = event.pointerId
    function onMove(next: PointerEvent): void {
      if (next.pointerId === pointerId) {
        move(next)
      }
    }
    function onUp(next: PointerEvent): void {
      if (next.pointerId === pointerId) {
        cleanup?.()
        cleanup = null
        finish()
      }
    }
    function onCancel(): void {
      cancel()
    }
    function dispose(): void {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
    }
    cleanup = dispose
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onCancel)
  }

  function resolveTarget(
    x: number,
    y: number,
    left: number,
    top: number,
  ): PanelDropTarget {
    const hit = document.elementFromPoint(x, y)
    const isDraggedColumn =
      hit?.closest<HTMLElement>('[data-dock-column]')?.dataset.dockColumn ===
      store.panel.drag?.columnId
    const element = isDraggedColumn ? null : hit
    const column = element?.closest<HTMLElement>('[data-dock-column]')
    const group = element?.closest<HTMLElement>('[data-dock-group]')
    const tab = element?.closest<HTMLElement>('[data-dock-tab]')
    const header = element?.closest<HTMLElement>('.panel-group__header')
    if (column) {
      const rect = column.getBoundingClientRect()
      const columnId = column.dataset.dockColumn
      if (x - rect.left < 18 || rect.right - x < 18 || !group) {
        const placement = x < rect.left + rect.width / 2 ? 'left' : 'right'
        preview.value = {
          height: rect.height,
          insertion: true,
          left: placement === 'left' ? rect.left : rect.right - 4,
          top: rect.top,
          width: 4,
        }
        return { columnId, placement }
      }
      const groupRect = group.getBoundingClientRect()
      const topDistance = y - groupRect.top
      const topDropZone = Math.min(42, groupRect.height / 2)
      const isTopEdge =
        !column.classList.contains('panel-column--collapsed') &&
        topDistance < Math.min(8, topDropZone)
      let placement: PanelDropTarget['placement'] = 'tab'
      if (isTopEdge || (!tab && !header && topDistance < topDropZone)) {
        placement = 'top'
      } else if (!tab && groupRect.bottom - y < 42) {
        placement = 'bottom'
      }
      let top = groupRect.top
      let height = groupRect.height
      let left = groupRect.left
      let width = groupRect.width
      let insertion = false
      if (placement === 'top') {
        height = 4
        insertion = true
      } else if (placement === 'bottom') {
        height = 4
        top = groupRect.bottom - height
        insertion = true
      } else if (tab) {
        const tabRect = tab.getBoundingClientRect()
        left = tabRect.left
        top = tabRect.top
        width = 4
        height = tabRect.height
        if (column.classList.contains('panel-column--collapsed')) {
          width = tabRect.width
          height = 4
        }
        insertion = true
      }
      preview.value = {
        height,
        insertion,
        left,
        top,
        width,
      }
      return {
        columnId,
        groupId: group.dataset.dockGroup,
        panelId: tab?.dataset.dockTab,
        placement,
      }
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

  function startDrag(
    event: PointerEvent,
    source: Omit<PanelDragState, 'target' | 'x' | 'y'>,
  ): void {
    if (event.button !== 0) {
      return
    }
    const startX = event.clientX
    const startY = event.clientY
    const handle = event.currentTarget as HTMLElement
    const column = handle.closest<HTMLElement>('[data-dock-column]')
    const group = handle.closest<HTMLElement>('[data-dock-group]')
    const surface = handle.closest<HTMLElement>('[data-panel-surface]')
    const sourceColumn = store.panel.findColumn(source.columnId)
    if (!sourceColumn) {
      return
    }
    const wholeColumn = store.panel.isWholeColumnDrag(source)
    const origin = wholeColumn ? column : (surface ?? group)
    const rect = origin?.getBoundingClientRect()
    if (!rect) {
      return
    }
    const collapsed = column?.classList.contains('panel-column--collapsed')
    const width = !wholeColumn && collapsed ? sourceColumn.width : rect.width
    let height = rect.height
    let headerOffset = 0
    if (!wholeColumn) {
      headerOffset = 18
      height = collapsed ? 480 : rect.height + headerOffset
    }
    const offsetX = Math.min(startX - rect.left, width)
    const offsetY = startY - rect.top + headerOffset
    event.preventDefault()
    let started = false
    track(
      event,
      (next) => {
        if (
          !started &&
          Math.hypot(next.clientX - startX, next.clientY - startY) < 5
        ) {
          return
        }
        if (!started) {
          started = true
          store.panel.beginDrag(
            { ...source, x: startX, y: startY },
            {
              collapsed: Boolean(collapsed),
              height,
              width,
              x: rect.left,
              y: rect.top,
            },
          )
        }
        next.preventDefault()
        const left = Math.max(
          0,
          Math.min(next.clientX - offsetX, window.innerWidth - width),
        )
        const top = Math.max(
          0,
          Math.min(next.clientY - offsetY, window.innerHeight - 180),
        )
        store.panel.moveDrag(left, top)
        store.panel.updateDrag(
          next.clientX,
          next.clientY,
          resolveTarget(next.clientX, next.clientY, left, top),
        )
      },
      () => {
        if (started) {
          suppressClick = true
          store.panel.finishDrag()
        }
        preview.value = null
      },
    )
  }

  function startResize(
    event: PointerEvent,
    move: (event: PointerEvent) => void,
  ): void {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    track(event, move, () => {
      store.panel.persist()
    })
  }

  function captureClick(event: MouseEvent): void {
    if (suppressClick) {
      event.stopPropagation()
      event.preventDefault()
      suppressClick = false
    }
  }

  function resetClickSuppression(): void {
    suppressClick = false
  }

  useEventListener(window, 'pointerdown', resetClickSuppression, {
    capture: true,
  })
  onBeforeUnmount(cancel)

  return { cancel, captureClick, preview, startDrag, startResize }
}

export type PanelInteractions = ReturnType<typeof usePanelInteractions>
