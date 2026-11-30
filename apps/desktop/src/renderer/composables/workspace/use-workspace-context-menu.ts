import { computed, ref } from 'vue'

import type { WindowAction } from '../../../shared/contracts'

/** 处理工作区文本编辑菜单及其关闭行为。 */
export function useWorkspaceContextMenu(
  invokeAction: (name: WindowAction) => void,
) {
  const contextMenu = ref<null | {
    editable: boolean
    selection: boolean
    x: number
    y: number
  }>(null)
  const contextItems = computed(() => [
    {
      action: 'cut' as const,
      enabled: Boolean(
        contextMenu.value?.editable && contextMenu.value.selection,
      ),
      label: 'client.workspace.editCut',
    },
    {
      action: 'copy' as const,
      enabled: Boolean(contextMenu.value?.selection),
      label: 'client.workspace.editCopy',
    },
    {
      action: 'paste' as const,
      enabled: Boolean(contextMenu.value?.editable),
      label: 'client.workspace.editPaste',
    },
    {
      action: 'selectAll' as const,
      enabled: true,
      label: 'client.workspace.editSelectAll',
    },
  ])
  function openContextMenu(event: MouseEvent): void {
    if (!(event.target instanceof HTMLElement)) {
      return
    }
    const target = event.target
    const input =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    const editable = input
      ? !target.readOnly && !target.disabled
      : target.isContentEditable
    const selection = input
      ? target.selectionStart !== target.selectionEnd
      : Boolean(window.getSelection()?.toString())
    if (!editable && !selection) {
      contextMenu.value = null
      return
    }
    event.preventDefault()
    contextMenu.value = {
      editable,
      selection,
      x: Math.min(event.clientX, window.innerWidth - 164),
      y: Math.min(event.clientY, window.innerHeight - 150),
    }
  }
  function contextAction(action: WindowAction): void {
    contextMenu.value = null
    invokeAction(action)
  }
  function handlePointerdown(event: PointerEvent): void {
    if (
      event.target instanceof Element &&
      !event.target.closest('.client__context-menu')
    ) {
      contextMenu.value = null
    }
  }
  function closeContextMenu(): void {
    contextMenu.value = null
  }

  return {
    closeContextMenu,
    contextAction,
    contextItems,
    contextMenu,
    handlePointerdown,
    openContextMenu,
  }
}
