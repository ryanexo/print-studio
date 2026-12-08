import type { Ref } from 'vue'

import { v7 as uuidv7 } from 'uuid'
import { watch } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { WorkspaceFeedback } from './interaction'

/** 处理一个宿主请求的对话框生命周期；请求被替换时撤回旧弹层。 */
export function useHostDialog<T extends { id: string }>(options: {
  complete: (result: DesktopDialogResult, request: T) => Promise<void>
  dialog: Pick<InteractionDialogApi, 'dismiss' | 'open'>
  request: Readonly<Ref<null | T>>
  run: WorkspaceFeedback['run']
  toDialog: (id: string, request: T) => DesktopDialogRequest
}): void {
  const { complete, dialog, request, run, toDialog } = options
  watch(
    () => request.value?.id,
    (requestId, _previous, onCleanup) => {
      const current = request.value
      if (!current || current.id !== requestId) {
        return
      }
      const id = uuidv7()
      let active = true
      onCleanup(() => {
        active = false
        dialog.dismiss(id)
      })
      void run(async () => {
        let result: DesktopDialogResult = null
        try {
          result = await dialog.open(toDialog(id, current))
        } finally {
          if (active && request.value?.id === current.id) {
            await complete(result, current)
          }
        }
      })
    },
    { immediate: true },
  )
}
