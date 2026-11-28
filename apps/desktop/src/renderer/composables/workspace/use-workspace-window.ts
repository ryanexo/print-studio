import { onBeforeUnmount, onMounted, ref } from 'vue'

import type { WindowAction } from '@/shared/contracts'
import type { InteractionWindowApi } from '@/shared/interaction'

import type { WorkspaceFeedback } from './interaction'

/** 同步原生窗口状态，并在卸载时释放窗口事件。 */
export function useWorkspaceWindow(options: {
  cancelDialogs: () => void
  closeWindow: () => Promise<void>
  run: WorkspaceFeedback['run']
  window: Pick<
    InteractionWindowApi,
    'action' | 'getShellState' | 'onCloseRequested' | 'onHidden' | 'onState'
  >
}) {
  const { cancelDialogs, closeWindow, run, window } = options
  const maximized = ref(false)
  const shell = ref({ developer: false, version: '' })
  let offWindowState: (() => void) | undefined
  let windowStateVersion = 0
  let disposed = false
  const offCloseRequested = window.onCloseRequested(() => void run(closeWindow))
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
