import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'

import type { PreferenceStorage } from '@/designer-types'
import type { ContextMenuItem } from '@/designer/commands/menu-types'

import type {
  DialogSession,
  DialogState,
  ExportDialogState,
  ThemeMode,
  ToastItem,
  UiRestoreState,
} from './types'

const THEME_MODE_KEY = 'print-studio:theme-mode'

function readThemeMode(
  storage: PreferenceStorage | undefined,
  capture: (error: unknown) => void,
): ThemeMode {
  try {
    const value = storage
      ? storage.get(THEME_MODE_KEY)
      : localStorage.getItem(THEME_MODE_KEY)
    return value === 'light' || value === 'dark' || value === 'system'
      ? value
      : 'dark'
  } catch (error) {
    capture(error)
    return 'dark'
  }
}

export function createUiStore(deps: {
  capturePreferenceError(error: unknown): void
  getElementId(): string | undefined
  getElementIds?(): string[]
  persistPreferences?: boolean
  preferenceStorage?: PreferenceStorage
}) {
  return defineStore('editor-ui', ({ action }) => {
    const themeMode = ref<ThemeMode>(
      deps.persistPreferences === false
        ? 'dark'
        : readThemeMode(deps.preferenceStorage, deps.capturePreferenceError),
    )

    function restorePreferences(): void {
      themeMode.value =
        deps.persistPreferences === false
          ? 'dark'
          : readThemeMode(deps.preferenceStorage, deps.capturePreferenceError)
    }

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

    const activeDialog = ref<DialogState>({ name: null })
    const suspendedDialogs = ref<DialogSession[]>([])
    const dialogSessionId = ref(0)
    const dialogElementId = ref<string>()
    const dialogElementIds = ref<string[]>([])
    let nextDialogSessionId = 0
    const dialogSessions = computed(() => {
      return function getDialogSessions(
        name: DialogState['name'],
      ): DialogSession[] {
        const sessions = suspendedDialogs.value.filter(
          (session) => session.dialog.name === name,
        )
        if (activeDialog.value.name === name) {
          sessions.push({
            dialog: activeDialog.value,
            elementId: dialogElementId.value,
            elementIds: dialogElementIds.value,
            id: dialogSessionId.value,
          })
        }
        return sessions
      }
    })
    const restoredState = ref<UiRestoreState>({})
    const restoreRevision = ref(0)

    const toasts = ref<ToastItem[]>([])
    const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()

    function restoreState(state: UiRestoreState): void {
      restoreRevision.value += 1
      restoredState.value = state
    }

    onScopeDispose(() => {
      for (const timer of toastTimers.values()) {
        clearTimeout(timer)
      }
      toastTimers.clear()
    })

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
        item.kind === 'error' ? 8000 : 5000,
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

    function openDialog(
      name: DialogState['name'],
      pageId?: string,
      groupId?: string,
      guideId?: string,
      extra?: Partial<DialogState>,
    ): void {
      dialogSessionId.value = ++nextDialogSessionId
      dialogElementId.value = deps.getElementId()
      dialogElementIds.value = deps.getElementIds?.() ?? []
      activeDialog.value = { groupId, guideId, name, pageId, ...extra }
    }

    function suspendDialog(): number | undefined {
      if (!activeDialog.value.name) {
        return undefined
      }

      const id = dialogSessionId.value
      suspendedDialogs.value.push({
        dialog: { ...activeDialog.value },
        elementId: dialogElementId.value,
        elementIds: dialogElementIds.value,
        id,
      })
      activeDialog.value = { name: null }
      return id
    }

    function resumeDialog(id: number): void {
      const session = suspendedDialogs.value.find((item) => item.id === id)
      if (!session) {
        return
      }

      discardSuspendedDialog(id)
      const selectedIds = deps.getElementIds?.() ?? []
      const hasChangedSelection =
        session.elementId !== deps.getElementId() ||
        Boolean(
          session.elementIds?.length &&
          (session.elementIds.length !== selectedIds.length ||
            session.elementIds.some(
              (elementId) => !selectedIds.includes(elementId),
            )),
        )

      if (session.dialog.name === 'element' && hasChangedSelection) {
        return
      }

      activeDialog.value = session.dialog
      dialogElementId.value = session.elementId
      dialogElementIds.value = session.elementIds ?? []
      dialogSessionId.value = session.id
    }

    const discardSuspendedDialog = action((id: number): void => {
      suspendedDialogs.value = suspendedDialogs.value.filter(
        (item) => item.id !== id,
      )
    }, 'discardSuspendedDialog')

    function clearSuspendedDialogs(): void {
      suspendedDialogs.value = []
    }

    function closeDialog(): void {
      activeDialog.value = { name: null }
      restoredState.value = {}
    }

    return {
      activeDialog,
      clearSuspendedDialogs,
      closeContextMenu,
      closeDialog,
      completeExportDialog,
      contextMenu,
      dialogElementId,
      dialogSessionId,
      dialogSessions,
      discardSuspendedDialog,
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
      resumeDialog,
      resumeToast,
      setThemeMode,
      suspendDialog,
      suspendedDialogs,
      themeMode,
      toast,
      toasts,
    }
  })()
}
