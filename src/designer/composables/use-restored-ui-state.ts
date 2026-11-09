import { watch } from 'vue'

import type { UiRestoreState } from '../stores/types'

import { useEditorContext } from '../context/editor-context'

export function useRestoredUiState<Key extends keyof UiRestoreState>(
  key: Key,
  restore: (value: UiRestoreState[Key]) => void,
): void {
  const ui = useEditorContext().store().ui

  watch(
    () => ui.restoredState,
    (state) => restore(state[key]),
    { flush: 'post', immediate: true },
  )
}
