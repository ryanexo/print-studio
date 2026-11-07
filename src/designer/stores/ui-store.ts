import { defineStore } from 'pinia'
import { onScopeDispose, ref } from 'vue'

import type { ContextMenuItem } from '@/designer/commands/menu-types'

import type { DialogState, ToastItem } from './types'

export function createUiStore() {
  return defineStore('editor-ui', () => {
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

    const activeDialog = ref<DialogState>({ name: null })

    const toasts = ref<ToastItem[]>([])
    const toastTimers = new Set<ReturnType<typeof setTimeout>>()

    onScopeDispose(() => {
      for (const timer of toastTimers) {
        clearTimeout(timer)
      }
      toastTimers.clear()
    })

    function toast(text: string, kind: ToastItem['kind'] = 'info'): void {
      const id = Date.now() + Math.random()
      toasts.value.push({ id, kind, text })
      const timer = setTimeout(() => {
        toasts.value = toasts.value.filter((item) => item.id !== id)
        toastTimers.delete(timer)
      }, 3200)
      toastTimers.add(timer)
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
      activeDialog.value = { groupId, guideId, name, pageId, ...extra }
    }

    function closeDialog(): void {
      activeDialog.value = { name: null }
    }
    return {
      activeDialog,
      closeContextMenu,
      closeDialog,
      contextMenu,
      openContextMenu,
      openDialog,
      toast,
      toasts,
    }
  })()
}
