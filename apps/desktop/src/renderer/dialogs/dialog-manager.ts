import { v7 as uuidv7 } from 'uuid'
import { computed, shallowRef } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '../../shared/contracts'
import type { InteractionDialogApi } from '../../shared/interaction'

import { trans } from '../locales/runtime'

/** 等待显示或完成的工作区弹层。 */
interface PendingDialog {
  presented: boolean
  request: DesktopDialogRequest
  resolve: (result: DesktopDialogResult) => void
}

/** 在工作区内按顺序显示弹层，并结算确认、取消和撤回结果。 */
export function createDialogManager() {
  const pending: PendingDialog[] = []
  const active = shallowRef<PendingDialog>()
  const request = computed(() => active.value?.request)
  const presented = computed(() => active.value?.presented === true)

  /** 仅在当前对话框面板挂载成功后启用模态交互。 */
  function present(id: string): void {
    const entry = active.value
    if (entry?.request.id === id && !entry.presented) {
      active.value = { ...entry, presented: true }
    }
  }

  /** 只完成当前显示的请求，忽略已撤回弹层发出的事件。 */
  function complete(id: string, result: DesktopDialogResult): void {
    const entry = active.value
    if (entry?.request.id !== id) {
      return
    }
    active.value = pending.shift()
    entry.resolve(result)
  }

  /** 将请求加入队列；同一个标识不可同时排队两次。 */
  async function open(
    value: DesktopDialogRequest,
  ): Promise<DesktopDialogResult> {
    if (
      active.value?.request.id === value.id ||
      pending.some((entry) => entry.request.id === value.id)
    ) {
      throw new Error('Duplicate dialog ID')
    }
    return new Promise((resolve) => {
      const entry = { presented: false, request: value, resolve }
      if (active.value) {
        pending.push(entry)
      } else {
        active.value = entry
      }
    })
  }

  const api: InteractionDialogApi = {
    async alert(options) {
      await open({ ...options, id: uuidv7(), kind: 'notice' })
    },
    async confirm(options) {
      const result = await open({
        ...options,
        cancelLabel: options.cancelLabel ?? trans('client.selection.cancel'),
        id: uuidv7(),
        kind: 'notice',
      })
      return result === true
    },
    dismiss(id) {
      const index = pending.findIndex((entry) => entry.request.id === id)
      if (index >= 0) {
        const [entry] = pending.splice(index, 1)
        entry.resolve(null)
        return
      }
      complete(id, null)
    },
    open,
    async prompt(options) {
      const result = await open({ ...options, id: uuidv7(), kind: 'prompt' })
      return typeof result === 'string' ? result : null
    },
  }

  return {
    ...api,
    cancelAll() {
      for (const entry of pending.splice(0)) {
        entry.resolve(null)
      }
      if (active.value) {
        complete(active.value.request.id, null)
      }
    },
    complete,
    present,
    presented,
    request,
  }
}
