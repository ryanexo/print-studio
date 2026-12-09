import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'

import type { DesktopApi } from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { DesktopUpdateState } from '../../../shared/update'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

import { trans } from '../../locales/runtime'
import { useHostDialog } from './use-host-dialog'

type ReadyUpdate = Extract<DesktopUpdateState, { phase: 'ready' }>

/** 订阅升级状态，使用工作区的对话框队列取得本地确认。 */
export function useWorkspaceUpdate({
  dialog,
  feedback,
  message,
  updates,
}: {
  dialog: Pick<InteractionDialogApi, 'alert' | 'dismiss' | 'open'>
  feedback: WorkspaceFeedback
  message: Pick<WorkspaceMessages, 'info'>
  updates: DesktopApi['updates']
}) {
  const title = () => trans('client.menu.update')
  const state = shallowRef<DesktopUpdateState>()
  const offered = computed(() =>
    state.value?.phase === 'offered' ? state.value : null,
  )
  let pending: Promise<DesktopUpdateState | undefined> | undefined
  let disposed = false
  let menuOpen = false

  /** 只采用最新刷新结果；进度通知不清除工作区其他业务的错误。 */
  function refresh(): Promise<DesktopUpdateState | undefined> {
    const next: Promise<DesktopUpdateState | undefined> = updates
      .state()
      .then((snapshot) => {
        if (disposed) {
          return undefined
        }
        if (pending !== next) {
          return pending
        }
        state.value = snapshot
        return snapshot
      })
    pending = next
    return next
  }

  /** 通知和首屏加载使用同一刷新路径。 */
  function synchronize(): void {
    void refresh().catch(feedback.reportError)
  }

  const off = updates.onChanged(synchronize)
  onMounted(synchronize)
  onBeforeUnmount(() => {
    disposed = true
    off()
  })
  useHostDialog({
    complete: (result, offer) => updates.decide(offer.id, result === true),
    dialog,
    request: offered,
    run: feedback.run,
    toDialog(id, offer) {
      return {
        cancelLabel: trans('client.selection.cancel'),
        confirmLabel: trans('client.update.approve'),
        id,
        kind: 'notice',
        message: trans('client.update.offer', {
          origin: offer.origin,
          size: (offer.size / (1024 * 1024)).toFixed(1),
          version: offer.version,
        }),
        title: title(),
      }
    },
  })
  watch(
    () => (state.value?.phase === 'ready' ? state.value.id : undefined),
    (id) => {
      if (id && state.value?.phase === 'ready') {
        const { canInstall, version } = state.value
        const key = canInstall ? 'readyHint' : 'verifiedOnly'
        void message
          .info(trans(`client.update.${key}`, { version }))
          .catch(feedback.reportError)
      }
    },
  )

  /** 展示已验证的包，仅在支持安装且用户确认时发起安装。 */
  async function showVerifiedPackage({
    canInstall,
    id,
    version,
  }: ReadyUpdate): Promise<void> {
    const decision = await dialog.open({
      canInstall,
      id,
      kind: 'update-ready',
      version,
    })
    if (canInstall && decision === true) {
      const result = await updates.install(id)
      if (result !== 'started') {
        await dialog.alert({
          message: trans(`client.update.${result}`),
          title: title(),
        })
      }
    } else if (decision === 'discard') {
      await updates.dismiss(id)
    }
  }

  /** 传输结束时撤回仅用于查看进度的弹层。 */
  async function showProgress(): Promise<void> {
    const id = uuidv7()
    const stop = watch(
      () => state.value?.phase,
      (phase) => {
        if (phase !== 'receiving') {
          dialog.dismiss(id)
        }
      },
    )
    try {
      await dialog.open({ id, kind: 'update-receiving' })
    } finally {
      stop()
    }
  }

  /** 从设置和工作区命令进入同一个升级入口。 */
  async function openUpdate(): Promise<void> {
    if (menuOpen) {
      return
    }
    menuOpen = true
    try {
      const current = await refresh()
      if (!current || current.phase === 'offered') {
        return
      }
      if (current.phase === 'ready') {
        await showVerifiedPackage(current)
      } else if (current.phase === 'receiving') {
        await showProgress()
      } else {
        await dialog.alert({
          message: trans(`client.update.${current.phase}`),
          title: title(),
        })
      }
    } finally {
      menuOpen = false
    }
  }
  return { openUpdate, updateState: state }
}
