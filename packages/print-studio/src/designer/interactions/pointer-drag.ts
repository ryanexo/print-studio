import { useEventListener } from '@vueuse/core'
import { nextTick, watch } from 'vue'

import type {
  DragSession,
  PointerDragHandle,
  PointerDragOptions,
} from '../../core/pointer-drag'
import type { EditorStore } from '../stores/editor-store'

import { startPointerDrag } from '../../core/pointer-drag'
import { getEditorErrors } from '../services/editor-resources'

/** 页面拖拽选项，移动回调同时接收当前 Shift 状态。 */
export type StagePointerDragOptions = Omit<PointerDragOptions, 'onMove'> & {
  onMove?: (session: DragSession, shiftPressed: boolean) => void
  trackShift?: boolean
}

/**
 * 启动页面拖拽，按帧合并指针变化，并在视口变化时重新计算当前位置。
 * @param store - 编辑器状态。
 * @param options - 指针会话选项。启用 `trackShift` 时，Shift 切换后立即重算当前位置。
 * @returns 用于结束或取消会话的句柄。
 */
export function startStagePointerDrag(
  store: EditorStore,
  options: StagePointerDragOptions,
): PointerDragHandle {
  let lastSession: DragSession | undefined
  let pendingSession: DragSession | undefined
  let frame = 0
  let isEnded = false
  let shiftPressed = false
  const stopListening = options.trackShift
    ? useEventListener(window, ['keydown', 'keyup'], (event) => {
        if (
          event.key !== 'Shift' ||
          event.shiftKey === shiftPressed ||
          isEnded
        ) {
          return
        }
        shiftPressed = event.shiftKey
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
      options.onMove?.(session, shiftPressed)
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
      shiftPressed = session.event.shiftKey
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
