import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount } from 'vue'

import type { EditorStore } from '@/designer/stores/editor-store'
import type { PanelDragState } from '@/designer/stores/types'

import { startPointerDrag } from '@/core/pointer-drag'

import { usePanelDropTarget } from './use-panel-drop-target'

export function usePanelInteractions(store: EditorStore) {
  const { preview, resolveTarget } = usePanelDropTarget(
    () => store.panel.drag?.columnId,
  )
  let cleanup: (() => void) | null = null
  let suppressClick = false

  function cancel(): void {
    const dispose = cleanup
    cleanup = null
    dispose?.()
    preview.value = null
    store.panel.cancelDrag()
  }

  function track(
    event: PointerEvent,
    move: (event: PointerEvent) => void,
    finish: () => void,
    threshold = 0,
    tag = 'panel-resize',
  ): void {
    cancel()
    const handle = startPointerDrag({
      cancelOnBlur: true,
      onCancel() {
        cleanup = null
        preview.value = null
        store.panel.cancelDrag()
      },
      onEnd() {
        cleanup = null
        finish()
      },
      onMove(session) {
        move(session.event)
      },
      pointerId: event.pointerId,
      startPoint: { x: event.clientX, y: event.clientY },
      tag,
      target: event.currentTarget as HTMLElement,
      threshold,
    })
    cleanup = handle.cancel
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
    const wholeColumn =
      store.panel.isWholeColumnDrag(source) &&
      !surface?.classList.contains('panel-group__surface--popout')
    const collapsed = Boolean(
      column?.classList.contains('panel-column--collapsed') && !surface,
    )
    let origin = surface ?? group
    if (wholeColumn) {
      origin = column
    } else if (collapsed && source.panelId) {
      origin = handle
    }
    const rect = origin?.getBoundingClientRect()
    if (!rect) {
      return
    }
    const width = rect.width
    let height = rect.height
    let headerOffset = 0
    if (!wholeColumn) {
      headerOffset = collapsed ? 22 : 18
      height = rect.height + headerOffset
    }
    const offsetX = Math.min(startX - rect.left, width)
    const offsetY = startY - rect.top + headerOffset
    event.preventDefault()
    let started = false
    track(
      event,
      (next) => {
        if (!started) {
          started = true
          store.panel.beginDrag(
            { ...source, x: startX, y: startY },
            {
              collapsed,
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
      5,
      'panel-drag',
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
