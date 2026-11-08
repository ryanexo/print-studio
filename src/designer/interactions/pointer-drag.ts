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
  let isEnded = false
  const stopWatching = watch(
    () => [
      store.view.zoom,
      store.view.scrollPos.left,
      store.view.scrollPos.top,
    ],
    async () => {
      try {
        await nextTick()
        if (!isEnded && lastSession) {
          options.onMove?.(lastSession)
        }
      } catch (error) {
        await getEditorErrors(store).capture(error, {
          metadata: { tag: options.tag },
          source: 'drag.viewport',
        })
      }
    },
    { flush: 'post' },
  )

  function finish(): void {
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
      options.onMove?.(session)
    },
  })
}
