import type { Ref } from 'vue'

import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, watch } from 'vue'

interface CaretActionOptions {
  action: Ref<HTMLElement | undefined>
  editor: Ref<HTMLElement | undefined>
  enabled: () => boolean
  layout: () => readonly unknown[]
  measureCaret: () => DOMRect | undefined
}

/** 在可见光标旁定位行内编辑按钮，保留按钮在编辑器内的焦点顺序。 */
export function useCaretAction(options: CaretActionOptions) {
  const anchor = computed(() => {
    return options.enabled() ? options.editor.value : undefined
  })
  const ownerDocument = computed(() => anchor.value?.ownerDocument)

  function updatePosition(): void {
    const action = options.action.value
    const root = anchor.value
    if (!action?.togglePopover) {
      return
    }
    if (!root) {
      action.togglePopover(false)
      return
    }

    const bounds = root.getBoundingClientRect()
    const caret = options.measureCaret() ?? getEmptyCaretBounds(root, bounds)
    const x = Math.max(bounds.left + 1, Math.min(caret.left, bounds.right - 1))
    const y = Math.max(
      bounds.top + 1,
      Math.min((caret.top + caret.bottom) / 2, bounds.bottom - 1),
    )
    // 以命中列表检测滚动裁切；选择器退场时可能仍覆盖已恢复焦点的编辑器。
    const isVisible = root.ownerDocument.elementsFromPoint(x, y).includes(root)
    if (
      caret.bottom <= bounds.top ||
      caret.top >= bounds.bottom ||
      !isVisible
    ) {
      action.togglePopover(false)
      return
    }

    action.togglePopover(true)
    const { height, width } = action.getBoundingClientRect()
    const { clientHeight, clientWidth } = root.ownerDocument.documentElement
    const above = caret.top - height
    const below = caret.bottom
    action.style.left = `${Math.max(0, Math.min(caret.left, clientWidth - width))}px`
    action.style.top = `${Math.max(0, Math.min(above >= 0 ? above : below, clientHeight - height))}px`
  }

  function focus(event: KeyboardEvent): void {
    const action = options.action.value
    if (action?.togglePopover && action.matches(':popover-open')) {
      event.preventDefault()
      action.querySelector('button')?.focus({ preventScroll: true })
    }
  }

  useEventListener(ownerDocument, 'selectionchange', updatePosition)
  useEventListener(ownerDocument, 'scroll', updatePosition, {
    capture: true,
    passive: true,
  })
  useEventListener(
    () => ownerDocument.value?.defaultView,
    'resize',
    updatePosition,
  )
  useResizeObserver(anchor, updatePosition)
  watch([anchor, options.action, options.layout], updatePosition, {
    flush: 'post',
  })

  return { focus }
}

function getEmptyCaretBounds(root: HTMLElement, bounds: DOMRect): DOMRect {
  const style = root.ownerDocument.defaultView?.getComputedStyle(root)
  const left =
    bounds.left + root.clientLeft + (parseFloat(style?.paddingLeft ?? '') || 0)
  const top =
    bounds.top + root.clientTop + (parseFloat(style?.paddingTop ?? '') || 0)
  const height = parseFloat(style?.lineHeight ?? '') || bounds.height
  return new DOMRect(left, top, 0, height)
}
