import { onBeforeUnmount, onMounted, ref } from 'vue'

import type { WindowAction } from '../../../shared/contracts'
import type {
  InteractionDialogApi,
  InteractionWindowApi,
} from '../../../shared/interaction'
import type { GeneralPreferenceChange } from '../../../shared/preferences'
import type { WorkspaceFeedback } from './interaction'

/** 同步原生窗口状态，并在卸载时释放窗口事件。 */
export function useWorkspaceWindow(options: {
  cancelDialogs: () => void
  dialog: Pick<InteractionDialogApi, 'open'>
  run: WorkspaceFeedback['run']
  saveGeneralSettings: (change: GeneralPreferenceChange) => Promise<void>
  window: Pick<
    InteractionWindowApi,
    'action' | 'getShellState' | 'onCloseRequested' | 'onHidden' | 'onState'
  >
}) {
  const { cancelDialogs, dialog, run, saveGeneralSettings, window } = options
  const maximized = ref(false)
  const shell = ref({ developer: false, version: '' })
  let offWindowState: (() => void) | undefined
  let windowStateVersion = 0
  let disposed = false
  let confirmingClose = false

  /** 同一时间只打开一个关闭确认对话框。 */
  async function confirmClose(canHide: boolean): Promise<void> {
    if (confirmingClose) {
      return
    }
    confirmingClose = true
    try {
      const result = await dialog.open({
        canHide,
        id: crypto.randomUUID(),
        kind: 'close-workspace',
      })
      if (
        disposed ||
        !result ||
        typeof result !== 'object' ||
        !('closeChoice' in result)
      ) {
        return
      }
      const { closeChoice, remember } = result
      if (closeChoice === 'hide' && !canHide) {
        return
      }
      if (remember) {
        await saveGeneralSettings({
          kind: 'rememberWindowClose',
          value: closeChoice,
        })
      }
      if (!disposed) {
        await window.action(
          closeChoice === 'hide' ? 'hide-to-tray' : 'confirm-close',
        )
      }
    } finally {
      confirmingClose = false
    }
  }

  const offCloseRequested = window.onCloseRequested(
    (canHide) => void run(() => confirmClose(canHide)),
  )
  const offHidden = window.onHidden(cancelDialogs)

  onMounted(() => {
    offWindowState = window.onState((state) => {
      windowStateVersion++
      maximized.value = state
    })
    void run(async () => {
      const version = windowStateVersion
      const state = await window.getShellState()
      if (disposed) {
        return
      }
      if (version === windowStateVersion) {
        maximized.value = state.maximized
      }
      shell.value = { developer: state.developer, version: state.version }
    })
  })
  onBeforeUnmount(() => {
    disposed = true
    offCloseRequested()
    offHidden()
    offWindowState?.()
  })

  /** 执行窗口操作并按工作区方式报告失败。 */
  function windowAction(action: WindowAction): void {
    void run(() => window.action(action))
  }

  return { maximized, shell, windowAction }
}
