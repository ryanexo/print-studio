import { MessagePlugin } from 'tdesign-vue-next'
import { ref } from 'vue'

import type { InteractionApi } from '../../shared/interaction'

import { createDialogManager } from '../dialogs/dialog-manager'

/** 管理工作区消息及持久错误状态。 */
export function createMessageManager() {
  const error = ref('')
  const messages = new Set<Awaited<ReturnType<typeof MessagePlugin.info>>>()
  let disposed = false

  async function show(
    theme: 'error' | 'info' | 'loading' | 'success' | 'warning',
    content: string,
  ) {
    const state: { instance?: Awaited<ReturnType<typeof MessagePlugin.info>> } =
      {}
    const instance = await MessagePlugin[theme]({
      content,
      duration: theme === 'loading' ? 0 : undefined,
      onClose() {
        if (state.instance) {
          messages.delete(state.instance)
        }
      },
    })
    state.instance = instance
    if (disposed) {
      instance.close()
    } else {
      messages.add(instance)
    }
    return {
      close() {
        messages.delete(instance)
        instance.close()
      },
    }
  }

  return {
    clearError() {
      error.value = ''
    },
    dispose() {
      disposed = true
      for (const message of messages) {
        message.close()
      }
      messages.clear()
    },
    error: (content: string) => show('error', content),
    errorState: error,
    info: (content: string) => show('info', content),
    loading: (content: string) => show('loading', content),
    setError(content: string) {
      error.value = content
    },
    success: (content: string) => show('success', content),
    warning: (content: string) => show('warning', content),
  }
}

/** 创建工作区消息服务与统一交互入口。 */
export function createInteraction(bridge: InteractionApi) {
  return {
    ...bridge,
    dialog: createDialogManager(),
    message: createMessageManager(),
  }
}

/** 从 Vue 组件或业务服务获取当前窗口的交互服务。 */
export function useInteraction() {
  currentInteraction ??= createInteraction(window.interaction)
  return currentInteraction
}

let currentInteraction: ReturnType<typeof createInteraction> | undefined
