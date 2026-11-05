import { defineStore } from 'pinia'
import { onScopeDispose, ref } from 'vue'

import type { ContextMenuItem } from '@/designer/ui/menu-types'

import { clamp } from '@/core/units'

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

    const PANEL_WIDTH_KEY = 'print-studio:panel-width'

    const PANEL_WIDTH_MIN = 240

    const PANEL_WIDTH_MAX = 560

    const PANEL_WIDTH_DEFAULT = 264

    function loadPanelWidth(): number {
      try {
        const value = Number(localStorage.getItem(PANEL_WIDTH_KEY))
        return Number.isFinite(value) && value > 0
          ? clamp(value, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX)
          : PANEL_WIDTH_DEFAULT
      } catch {
        return PANEL_WIDTH_DEFAULT
      }
    }

    const rightPanelWidth = ref(loadPanelWidth())

    function setRightPanelWidth(value: number): void {
      rightPanelWidth.value = Math.round(
        clamp(value, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX),
      )
      try {
        localStorage.setItem(PANEL_WIDTH_KEY, String(rightPanelWidth.value))
      } catch {
        // 存储失败（隐私模式等）不影响使用
      }
    }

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
    ): void {
      activeDialog.value = { groupId, guideId, name, pageId }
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
      rightPanelWidth,
      setRightPanelWidth,
      toast,
      toasts,
    }
  })()
}
