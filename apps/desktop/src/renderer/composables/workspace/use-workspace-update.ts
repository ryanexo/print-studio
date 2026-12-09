import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'

import type { DesktopApi } from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { DesktopUpdateState } from '../../../shared/update'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

import { trans } from '../../locales/runtime'
import { useHostDialog } from './use-host-dialog'

/** 可在工作区查看或安装的已验证升级包。 */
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
  let verifiedDialog:
    | undefined
    | { completion: Promise<void>; dialogId: string; updateId: string }
  let progressDialogId: string | undefined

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
    dismissVerifiedPackage()
    if (progressDialogId) {
      dialog.dismiss(progressDialogId)
    }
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
      if (verifiedDialog && verifiedDialog.updateId !== id) {
        dismissVerifiedPackage()
      }
      const current = state.value
      if (!id || current?.phase !== 'ready') {
        return
      }
      if (current.canInstall) {
        void showVerifiedPackage(current)
        return
      }
      void message
        .info(trans('client.update.verifiedOnly', { version: current.version }))
        .catch(feedback.reportError)
    },
  )

  /** 自动提示和设置入口共用同一安装确认，避免重复排队。 */
  function showVerifiedPackage(update: ReadyUpdate): Promise<void> {
    if (verifiedDialog?.updateId === update.id) {
      return verifiedDialog.completion
    }

    dismissVerifiedPackage()
    const dialogId = uuidv7()
    const completion = confirmVerifiedPackage(update, dialogId)
      .catch(feedback.reportError)
      .finally(() => {
        if (verifiedDialog?.dialogId === dialogId) {
          verifiedDialog = undefined
        }
      })
    verifiedDialog = { completion, dialogId, updateId: update.id }
    return completion
  }

  /** 撤回已失效的安装确认，同时禁止迟到的确认事件发起安装。 */
  function dismissVerifiedPackage(): void {
    if (!verifiedDialog) {
      return
    }
    const { dialogId } = verifiedDialog
    verifiedDialog = undefined
    dialog.dismiss(dialogId)
  }

  /** 仅在该包仍可用且用户明确确认时发起安装。 */
  async function confirmVerifiedPackage(
    { canInstall, id, version }: ReadyUpdate,
    dialogId: string,
  ): Promise<void> {
    const decision = await dialog.open({
      canInstall,
      id: dialogId,
      kind: 'update-ready',
      version,
    })
    if (
      verifiedDialog?.dialogId !== dialogId ||
      state.value?.phase !== 'ready' ||
      state.value.id !== id
    ) {
      return
    }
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
    progressDialogId = id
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
      progressDialogId = undefined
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
      if (disposed || !current || current.phase === 'offered') {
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
