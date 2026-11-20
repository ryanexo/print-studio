import { nextTick, watch } from 'vue'

import type {
  DragSession,
  PointerDragHandle,
  PointerDragOptions,
} from '@/core/pointer-drag'
import type { EditorStore } from '@/designer/stores/editor-store'

import { startPointerDrag } from '@/core/pointer-drag'
import { getEditorErrors } from '@/designer/services/editor-resources'

export function startStagePointerDrag(
  store: EditorStore,
  options: PointerDragOptions,
): PointerDragHandle {
  let lastSession: DragSession | undefined
  let pendingSession: DragSession | undefined
  let frame = 0
  let isEnded = false
  const stopWatching = watch(
    () => [
      store.view.zoom,
      store.view.scrollPos.left,
      store.view.scrollPos.top,
    ],
    async () => {
      await nextTick()
      if (!isEnded && lastSession) {
        pendingSession = lastSession
        flushMove('drag.viewport')
      }
    },
    { flush: 'post' },
  )

  function flushMove(source = 'drag.move'): void {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }

    const session = pendingSession
    pendingSession = undefined
    if (!session || isEnded) {
      return
    }

    try {
      options.onMove?.(session)
    } catch (error) {
      void getEditorErrors(store).capture(error, {
        metadata: { tag: options.tag },
        source,
      })
    }
  }

  function finish(): void {
    flushMove()
    isEnded = true
    stopWatching()
  }

  return startPointerDrag({
    ...options,
    onCancel(session, moved) {
      finish()
      if (options.onCancel) {
        options.onCancel(session, moved)
      } else {
        options.onEnd?.(session, moved)
      }
    },
    onEnd(session, moved) {
      finish()
      options.onEnd?.(session, moved)
    },
    onMove(session) {
      lastSession = session
      pendingSession = session

      // 每帧只处理最新位置，避免重复触发布局与文档监听。
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          flushMove()
        })
      }
    },
  })
}
