import { computed } from 'vue'

import type { DialogName, DialogSession } from '../stores/types'

import { useEditorContext } from '../context/editor-context'

export function useDialogSession(
  name: DialogName | readonly DialogName[],
  getSession: () => DialogSession | undefined,
) {
  const ui = useEditorContext().store().ui
  const dialog = computed(() => getSession()?.dialog ?? ui.activeDialog)
  const sessionId = computed(() => getSession()?.id ?? ui.dialogSessionId)
  const isActive = computed(() => {
    const activeName = ui.activeDialog.name
    return (
      activeName !== null &&
      (typeof name === 'string'
        ? activeName === name
        : name.includes(activeName)) &&
      sessionId.value === ui.dialogSessionId
    )
  })

  function cancel(): void {
    if (isActive.value) {
      ui.dialogs.cancel(sessionId.value)
    }
  }

  function confirm(value?: unknown): void {
    if (isActive.value) {
      ui.dialogs.confirm(sessionId.value, value)
    }
  }

  return { cancel, confirm, dialog, isActive, sessionId }
}
