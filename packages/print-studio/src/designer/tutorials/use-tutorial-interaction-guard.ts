import { onBeforeUnmount, watch } from 'vue'

import type { EditorContext } from '../context/editor-context'

import {
  isTutorialInteractionAllowed,
  TUTORIAL_GUARDED_EVENTS,
} from './interaction-guard'

export function useTutorialInteractionGuard(
  ctx: EditorContext,
  getRoot: () => HTMLElement | undefined,
): void {
  const tutorial = ctx.store().tutorial
  let attachedWindow: undefined | Window

  function guardInteraction(event: Event): void {
    if (tutorial.phase !== 'running') {
      return
    }

    // 脚本 click() 的默认行为会为复选框派发可信 input/change。
    // 用户的激活点击已在捕获阶段阻止，不会产生这些后续变更事件。
    const isCheckboxChange =
      (event.type === 'input' || event.type === 'change') &&
      event.target instanceof Element &&
      event.target.matches('input[type="checkbox"], input[type="radio"]')
    if (tutorial.executing && (!event.isTrusted || isCheckboxChange)) {
      return
    }

    if (!isTutorialInteractionAllowed(event)) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }

  /** 在 window 捕获阶段拦截，先于 document 和元素的交互监听器。 */
  function attachListeners(owner: Document): void {
    const view = owner.defaultView
    if (!view || attachedWindow === view) {
      return
    }

    detachListeners()
    attachedWindow = view
    for (const event of TUTORIAL_GUARDED_EVENTS) {
      view.addEventListener(event, guardInteraction, {
        capture: true,
        passive: false,
      })
    }
  }

  function detachListeners(): void {
    for (const event of TUTORIAL_GUARDED_EVENTS) {
      attachedWindow?.removeEventListener(event, guardInteraction, true)
    }
    attachedWindow = undefined
  }

  watch(
    () => {
      return {
        phase: tutorial.phase,
        root: getRoot(),
      }
    },
    ({ phase, root }) => {
      if (phase === 'running' && root) {
        attachListeners(root.ownerDocument)
      } else {
        detachListeners()
      }
    },
    { flush: 'sync', immediate: true },
  )
  onBeforeUnmount(detachListeners)
}
