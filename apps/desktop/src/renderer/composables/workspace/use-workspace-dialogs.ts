import type { Ref } from 'vue'

import { nextTick, onBeforeUnmount, watch } from 'vue'

import type {
  DesktopDialogRequest,
  PairingApproval,
  PrinterSelection,
} from '../../../shared/contracts'
import type { createDialogManager } from '../../dialogs/dialog-manager'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

import { useHostDialog } from './use-host-dialog'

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
