import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef } from 'vue'

import type { PreferenceStorage } from '../../designer-types'
import type { ContextMenuItem } from '../commands/menu-types'
import type {
  DialogAbortReason,
  DialogContextHandle,
  DialogName,
  DialogResult,
  DialogSession,
  DialogState,
  ExportDialogState,
  ThemeMode,
  ToastItem,
  UiRestoreState,
} from './types'

import { DEFAULT_THEME_MODE } from '../config/theme'

type DialogEntry =
  { id: number; kind: 'context' } | { kind: 'dialog'; session: DialogSession }

/** 自栈顶向下查找最近的编辑上下文标记位置；无上下文时返回 -1。 */
function findContextIndex(stack: readonly DialogEntry[]): number {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].kind === 'context') {
      return i
    }
  }
  return -1
}

const EMPTY_DIALOG: DialogState = { name: null }

const THEME_MODE_KEY = 'print-studio:theme-mode'

/** 读取持久化的主题偏好；无有效值时由调用方使用默认主题。 */
function readThemeMode(
  storage: PreferenceStorage | undefined,
  capture: (error: unknown) => void,
): ThemeMode | undefined {
  try {
    const value = storage
      ? storage.get(THEME_MODE_KEY)
      : localStorage.getItem(THEME_MODE_KEY)
    return value === 'light' || value === 'dark' || value === 'system'
      ? value
      : undefined
  } catch (error) {
    capture(error)
    return undefined
  }
}

/**
 * UI 状态 store：主题（ThemeMode）、全局通知（toast）、右键菜单、导出进度与对话框会话栈。
 *
 * 职责：
 * - 主题：`themeMode`（浅色 / 深色 / 跟随系统外观），经 `setThemeMode` 修改并持久化，`restorePreferences` 重新读取；
 * - 通知：`toast(text, kind)` 弹出自动消失的全局通知，支持 `pauseToast` / `resumeToast` / `dismissToast`；
 * - 对话框会话：经 `dialogs` 命名空间打开、推进与结束会话（见 `dialogs` 注释），会话绑定当前编辑上下文；
 * - 会话恢复：`restoreState` 记录界面状态快照（`restoredState` / `restoreRevision`）；
 * - 右键菜单 `contextMenu` 与导出进度对话框 `exportDialog` 状态。
 *
 * 经聚合入口装配依赖，通过 `store.ui.*` 命名空间访问。
 *
 * @example
 * ```ts
 * store.ui.toast('已保存', 'success')
 * const result = await store.ui.dialogs.push('repeat', { groupId })
 * if (result.status === 'confirmed') applyRepeat(result.value)
 * ```
 */
export function createUiStore(deps: {
  canRestoreDialog?(session: DialogSession): boolean
  capturePreferenceError(error: unknown): void
  defaultThemeMode?: ThemeMode
  getElementId(): string | undefined
  getElementIds?(): string[]
  persistPreferences?: boolean
  preferenceStorage?: PreferenceStorage
}) {
  return defineStore('editor-ui', ({ action }) => {
    const defaultThemeMode = deps.defaultThemeMode ?? DEFAULT_THEME_MODE

    /** 解析当前存储中的主题；没有有效偏好时返回默认主题。 */
    function resolveThemeMode(): ThemeMode {
      if (deps.persistPreferences === false) {
        return defaultThemeMode
      }
      return (
        readThemeMode(deps.preferenceStorage, deps.capturePreferenceError) ??
        defaultThemeMode
      )
    }

    /** 当前主题：`'light'` / `'dark'` / `'system'`（跟随系统外观设置）。 */
    const themeMode = ref(resolveThemeMode())

    function restorePreferences(): void {
      themeMode.value = resolveThemeMode()
    }

    /** 设置主题并持久化到界面偏好存储。 */
    function setThemeMode(mode: ThemeMode): void {
      themeMode.value = mode

      if (deps.persistPreferences === false) {
        return
      }

      try {
        if (deps.preferenceStorage) {
          deps.preferenceStorage.set(THEME_MODE_KEY, mode)
        } else {
          localStorage.setItem(THEME_MODE_KEY, mode)
        }
      } catch (error) {
        deps.capturePreferenceError(error)
      }
    }

    const contextMenu = ref<{
      items: ContextMenuItem[]
      open: boolean
      x: number
      y: number
    }>({
      items: [],
      open: false,
      x: 0,
      y: 0,
    })

    const exportDialog = ref<ExportDialogState | null>(null)

    function openExportDialog(format: ExportDialogState['format']): void {
      exportDialog.value = { completed: false, format, minimized: false }
    }

    function minimizeExportDialog(minimized: boolean): void {
      if (exportDialog.value) {
        exportDialog.value.minimized = minimized
      }
    }

    function completeExportDialog(): void {
      if (exportDialog.value) {
        exportDialog.value.completed = true
      }
    }

    function finishExportDialog(): void {
      exportDialog.value = null
    }

    /** 对话框会话栈：编辑上下文标记与对话框会话按打开顺序排列。 */
    const dialogStack = shallowRef<DialogEntry[]>([])
    const dialogResolvers = new Map<number, (result: DialogResult) => void>()
    let nextDialogId = 0
    const activeSession = computed(() => {
      const entry = dialogStack.value.at(-1)
      return entry?.kind === 'dialog' ? entry.session : undefined
    })
    /** 当前会话的对话框状态；无会话时 `name` 为 `null`。 */
    const activeDialog = computed(
      () => activeSession.value?.dialog ?? EMPTY_DIALOG,
    )
    const dialogSessionId = computed(() => activeSession.value?.id ?? 0)
    const dialogElementId = computed(() => activeSession.value?.elementId)
    /** 按名称获取栈内全部同名对话框会话。 */
    const dialogSessions = computed(() => {
      return function getDialogSessions(name: DialogName): DialogSession[] {
        return dialogStack.value.flatMap((entry) => {
          return entry.kind === 'dialog' && entry.session.dialog.name === name
            ? [entry.session]
            : []
        })
      }
    })
    const restoredState = ref<UiRestoreState>({})
    const restoreRevision = ref(0)

    const toasts = ref<ToastItem[]>([])
    const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()

    /** 记录界面状态恢复快照，`restoreRevision` 随之递增以驱动消费方响应。 */
    function restoreState(state: UiRestoreState): void {
      restoreRevision.value += 1
      restoredState.value = state
    }

    onScopeDispose(() => {
      for (const timer of toastTimers.values()) {
        clearTimeout(timer)
      }
      toastTimers.clear()
      clearDialogs('disposed')
    })

    /** 弹出全局通知，自动消失（错误 5 秒，其余 2.5 秒）。 */
    function toast(text: string, kind: ToastItem['kind'] = 'info'): void {
      const id = Date.now() + Math.random()
      toasts.value.push({ id, kind, text })
      resumeToast(id)
    }

    function pauseToast(id: number): void {
      clearTimeout(toastTimers.get(id))
      toastTimers.delete(id)
    }

    function dismissToast(id: number): void {
      pauseToast(id)
      toasts.value = toasts.value.filter((item) => item.id !== id)
    }

    function resumeToast(id: number): void {
      pauseToast(id)
      const item = toasts.value.find((candidate) => candidate.id === id)
      if (!item) {
        return
      }

      const timer = setTimeout(
        () => {
          dismissToast(id)
        },
        item.kind === 'error' ? 5000 : 2500,
      )
      toastTimers.set(id, timer)
    }

    function openContextMenu(
      clientX: number,
      clientY: number,
      items: ContextMenuItem[],
    ): void {
      contextMenu.value = { items, open: true, x: clientX, y: clientY }
    }

    function closeContextMenu(): void {
      contextMenu.value = { ...contextMenu.value, open: false }
    }

    function createDialogEntry(
      name: DialogName,
      props: Omit<DialogState, 'name'>,
    ): Extract<DialogEntry, { kind: 'dialog' }> {
      return {
        kind: 'dialog',
        session: {
          dialog: { ...props, name },
          elementId: deps.getElementId(),
          elementIds: deps.getElementIds?.() ?? [],
          id: ++nextDialogId,
        },
      }
    }

    function waitForResult(id: number): Promise<DialogResult> {
      return new Promise((resolve) => {
        dialogResolvers.set(id, resolve)
      })
    }

    function resolveDialog(id: number, result: DialogResult): void {
      const resolve = dialogResolvers.get(id)
      dialogResolvers.delete(id)
      resolve?.(result)
    }

    function abortEntries(
      entries: readonly DialogEntry[],
      reason: DialogAbortReason,
    ): void {
      for (const entry of entries) {
        resolveDialog(entry.kind === 'dialog' ? entry.session.id : entry.id, {
          reason,
          status: 'aborted',
        })
      }
    }

    function openDialogState(
      name: DialogName,
      props: Omit<DialogState, 'name'> = {},
    ): void {
      const stack = dialogStack.value
      const start = findContextIndex(stack) + 1
      const entry = createDialogEntry(name, props)
      restoredState.value = {}
      dialogStack.value = [...stack.slice(0, start), entry]
      abortEntries(stack.slice(start), 'replaced')
    }

    /**
     * 按位置参数打开对话框；`name` 为空时关闭当前对话框。
     *
     * @param pageId - 预设的目标页 id
     * @param groupId - 预设的循环区块 id
     * @param guideId - 预设的参考线 id
     * @param extra - 其余对话框状态字段
     */
    function openDialog(
      name: DialogState['name'],
      pageId?: string,
      groupId?: string,
      guideId?: string,
      extra?: Omit<DialogState, 'name'>,
    ): void {
      if (name) {
        openDialogState(name, { groupId, guideId, pageId, ...extra })
      } else {
        closeDialog()
      }
    }

    function pushDialog(
      name: DialogName,
      props: Omit<DialogState, 'name'> = {},
    ): Promise<DialogResult> {
      const entry = createDialogEntry(name, props)
      const result = waitForResult(entry.session.id)
      restoredState.value = {}
      dialogStack.value = [...dialogStack.value, entry]
      return result
    }

    function finishDialog(sessionId: number, result: DialogResult): boolean {
      if (activeSession.value?.id !== sessionId) {
        return false
      }

      restoreDialogStack(dialogStack.value.slice(0, -1))
      resolveDialog(sessionId, result)
      return true
    }

    function confirmDialog(sessionId: number, value?: unknown): boolean {
      return finishDialog(sessionId, { status: 'confirmed', value })
    }

    function cancelDialog(sessionId: number): boolean {
      return finishDialog(sessionId, { status: 'cancelled' })
    }

    /** 关闭当前对话框会话，以 `cancelled` 结束。 */
    function closeDialog(): void {
      cancelDialog(dialogSessionId.value)
    }

    function enterDialogContext(): DialogContextHandle {
      const id = ++nextDialogId
      const result = waitForResult(id)
      restoredState.value = {}
      dialogStack.value = [...dialogStack.value, { id, kind: 'context' }]
      return { id, result }
    }

    function restoreDialogStack(
      stack: DialogEntry[],
      restoreParent = true,
    ): void {
      const start = findContextIndex(stack) + 1
      let end = stack.length
      if (!restoreParent) {
        end = start
      } else {
        const invalidIndex = stack.findIndex((entry, index) => {
          return (
            index >= start &&
            entry.kind === 'dialog' &&
            deps.canRestoreDialog?.(entry.session) === false
          )
        })
        if (invalidIndex !== -1) {
          end = invalidIndex
        }
      }

      restoredState.value = {}
      dialogStack.value = stack.slice(0, end)
      abortEntries(stack.slice(end), 'invalid-context')
    }

    function leaveDialogContext(
      id: number,
      restoreParent: boolean,
      result: DialogResult,
    ): void {
      const stack = dialogStack.value
      const index = findContextIndex(stack)
      const context = stack[index]
      if (context?.kind !== 'context' || context.id !== id) {
        return
      }

      restoreDialogStack(stack.slice(0, index), restoreParent)
      abortEntries(stack.slice(index + 1), 'context-ended')
      resolveDialog(id, result)
    }

    function clearDialogs(reason: DialogAbortReason): void {
      const stack = dialogStack.value
      restoredState.value = {}
      dialogStack.value = []
      abortEntries(stack, reason)
    }

    /**
     * 对话框会话 API（命名空间 action）：
     * - `open(name, props)`：在当前编辑上下文打开对话框，替换同上下文内的旧对话框链；
     * - `push(name, props)`：挂起父会话并在其上打开新对话框，返回结果 Promise；
     * - `confirm(sessionId, value)` / `cancel(sessionId)`：结束当前会话，结果为 `confirmed` / `cancelled`；
     * - `enterContext()` / `leaveContext(id, restoreParent, result)`：标记编辑上下文边界，
     *   离开时结束该上下文内的会话并按 `restoreParent` 决定是否恢复外层会话；
     * - `clear(reason)`：按原因清空全部会话。
     *
     * Promise 在存在有效父会话恢复后完成，结果为 `confirmed`、`cancelled`
     * 或带原因的 `aborted`；取消与中止均不抛异常。
     */
    const dialogs = {
      cancel: action(cancelDialog, 'cancelDialog'),
      clear: action(clearDialogs, 'clearDialogs'),
      confirm: action(confirmDialog, 'confirmDialog'),
      enterContext: action(enterDialogContext, 'enterDialogContext'),
      leaveContext: action(leaveDialogContext, 'leaveDialogContext'),
      open: action(openDialogState, 'openDialogState'),
      push: action(pushDialog, 'pushDialog'),
    }

    return {
      activeDialog,
      closeContextMenu,
      closeDialog,
      completeExportDialog,
      contextMenu,
      dialogElementId,
      dialogs,
      dialogSessionId,
      dialogSessions,
      dialogStack,
      dismissToast,
      exportDialog,
      finishExportDialog,
      minimizeExportDialog,
      openContextMenu,
      openDialog,
      openExportDialog,
      pauseToast,
      restoredState,
      restorePreferences,
      restoreRevision,
      restoreState,
      resumeToast,
      setThemeMode,
      themeMode,
      toast,
      toasts,
    }
  })()
}
