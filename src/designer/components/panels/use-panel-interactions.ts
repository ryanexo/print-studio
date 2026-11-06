import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount, ref } from 'vue'

import type { EditorStore } from '@/designer/stores/editor-store'
import type { PanelDragState, PanelDropTarget } from '@/designer/stores/types'

export function usePanelInteractions(store: EditorStore) {
  const preview = ref<null | {
    height: number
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

  function resolveTarget(x: number, y: number): PanelDropTarget {
    const element = document.elementFromPoint(x, y)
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
          left: placement === 'left' ? rect.left : rect.right - 4,
          top: rect.top,
          width: 4,
        }
        return { columnId, placement }
      }
      const groupRect = group.getBoundingClientRect()
      let placement: PanelDropTarget['placement'] = 'tab'
      if (!tab && !header && y - groupRect.top < 42) {
        placement = 'top'
      } else if (!tab && groupRect.bottom - y < 42) {
        placement = 'bottom'
      }
      let top = groupRect.top
      let height = groupRect.height
      if (placement === 'top') {
        height = Math.min(60, height / 2)
      } else if (placement === 'bottom') {
        height = Math.min(60, height / 2)
        top = groupRect.bottom - height
      }
      preview.value = {
        height,
        left: groupRect.left,
        top,
        width: groupRect.width,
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
        left: dockRect.right - 4,
        top: dockRect.top,
        width: 4,
      }
      return { placement: 'after' }
    }
    const width =
      store.panel.findColumn(store.panel.drag?.columnId ?? '')?.width ?? 280
    const left = Math.max(0, Math.min(x - 30, window.innerWidth - width))
    const top = Math.max(0, Math.min(y - 12, window.innerHeight - 180))
    preview.value = { height: 180, left, top, width }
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
    let started = false
    track(
      event,
      function (next) {
        if (
          !started &&
          Math.hypot(next.clientX - startX, next.clientY - startY) < 5
        ) {
          return
        }
        if (!started) {
          started = true
          store.panel.beginDrag({ ...source, x: startX, y: startY })
        }
        next.preventDefault()
        store.panel.updateDrag(
          next.clientX,
          next.clientY,
          resolveTarget(next.clientX, next.clientY),
        )
      },
      function () {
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
    track(event, move, function () {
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
