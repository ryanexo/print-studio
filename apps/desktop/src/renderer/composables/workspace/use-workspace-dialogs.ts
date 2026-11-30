import type { Ref } from 'vue'

import { v7 as uuidv7 } from 'uuid'
import { nextTick, onBeforeUnmount, watch } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
  PairingApproval,
  PrinterSelection,
} from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { createDialogManager } from '../../dialogs/dialog-manager'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

/** 处理一个宿主请求的对话框生命周期；请求被替换时撤回旧弹层。 */
function useHostDialog<T extends { id: string }>(options: {
  complete: (result: DesktopDialogResult) => Promise<void>
  dialog: Pick<InteractionDialogApi, 'dismiss' | 'open'>
  request: Readonly<Ref<null | T>>
  run: WorkspaceFeedback['run']
  toDialog: (id: string, request: T) => DesktopDialogRequest
}): void {
  const { complete, dialog, request, run, toDialog } = options
  watch(request, (current, _previous, onCleanup) => {
    if (!current) {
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
          await complete(result)
        }
      }
    })
  })
}

/** 编排配对和打印机弹层，关闭后恢复触发元素或标题的焦点。 */
export function useWorkspaceDialogs(options: {
  completePairingApproval: (approved: boolean) => Promise<void>
  completePrinterSelection: (selected: null | string) => Promise<void>
  dialog: Pick<
    ReturnType<typeof createDialogManager>,
    'cancelAll' | 'dismiss' | 'open' | 'request'
  >
  heading: Readonly<Ref<HTMLElement | undefined>>
  message: Pick<WorkspaceMessages, 'dispose'>
  onOpen: () => HTMLElement | undefined
  pairingApproval: Readonly<Ref<null | PairingApproval>>
  printerSelection: Readonly<Ref<null | PrinterSelection>>
  run: WorkspaceFeedback['run']
}): void {
  const { dialog, heading, message, run } = options
  let trigger: HTMLElement | undefined
  let disposed = false
  watch(dialog.request, (request, previous) => {
    if (request && !previous) {
      trigger = options.onOpen()
    } else if (!request) {
      const restoreTarget = trigger
      trigger = undefined
      void nextTick(() => {
        if (disposed || dialog.request.value) {
          return
        }
        restoreTarget?.focus({ preventScroll: true })
        if (
          document.activeElement !== restoreTarget ||
          restoreTarget === document.body
        ) {
          heading.value?.focus({ preventScroll: true })
        }
      })
    }
  })
  useHostDialog({
    complete: (result) => options.completePairingApproval(result === true),
    dialog,
    request: options.pairingApproval,
    run,
    toDialog: (id, request) => {
      const value: DesktopDialogRequest = { id, kind: 'pairing', request }
      return value
    },
  })
  useHostDialog({
    complete: (result) =>
      options.completePrinterSelection(
        typeof result === 'string' ? result : null,
      ),
    dialog,
    request: options.printerSelection,
    run,
    toDialog: (id, request) => {
      const value: DesktopDialogRequest = { id, kind: 'printer', request }
      return value
    },
  })
  onBeforeUnmount(() => {
    disposed = true
    dialog.cancelAll()
    message.dispose()
  })
}
