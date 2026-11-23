import { useEventListener } from '@vueuse/core'
import { nextTick, watch } from 'vue'

import type {
  DragSession,
  PointerDragHandle,
  PointerDragOptions,
} from '@/core/pointer-drag'
import type { EditorStore } from '@/designer/stores/editor-store'

import { startPointerDrag } from '@/core/pointer-drag'
import { getEditorErrors } from '@/designer/services/editor-resources'

/**
 * 启动页面拖拽，按帧合并指针变化，并在视口变化时重新计算当前位置。
 * @param store - 编辑器状态。
 * @param options - 指针会话选项。提供 `onShiftChange` 时，Shift 切换后立即重算当前位置。
 * @returns 用于结束或取消会话的句柄。
 */
export function startStagePointerDrag(
  store: EditorStore,
  options: PointerDragOptions & { onShiftChange?: (pressed: boolean) => void },
): PointerDragHandle {
  let lastSession: DragSession | undefined
  let pendingSession: DragSession | undefined
  let frame = 0
  let isEnded = false
  const onShiftChange = options.onShiftChange
  const stopListening = onShiftChange
    ? useEventListener(window, ['keydown', 'keyup'], (event) => {
        if (event.key !== 'Shift' || event.repeat || isEnded) {
          return
        }
        flushMove()
        onShiftChange(event.shiftKey)
        if (lastSession) {
          pendingSession = lastSession
          flushMove()
        }
      })
    : undefined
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
    stopListening?.()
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
