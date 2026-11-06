import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementNode } from '@/core/types'

import { cloneElement, createId } from '@/core/document-model'
import { translateNodePatch } from '@/core/geometry'
import { trans } from '@/locales/runtime'

import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { createSelectionStore } from './selection-store'
import type { createTemplateStore } from './template-store'
import type { createUiStore } from './ui-store'

export function createClipboardStore(deps: {
  element: Pick<ReturnType<typeof createElementStore>, 'removeSelected'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'active'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'set' | 'unlockedNodes'
  >
  template: Pick<ReturnType<typeof createTemplateStore>, 'editingPage'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-clipboard', ({ action }) => {
    const { unlockedNodes: selectedNodes } = toRefs(deps.selection)
    const toast = deps.ui.toast
    const removeSelection = deps.element.removeSelected
    const { active: activePage } = toRefs(deps.page)
    const { editingPage: templateEditingPage } = toRefs(deps.template)
    const pushHistory = deps.history.commit

    const clipboard = ref<ElementNode[]>([])

    const copySelection = action(function copySelection(): void {
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return
      }
      clipboard.value = nodes.map((node) => cloneElement(node))
      toast(
        trans('designer.clipboardStore.selectionCopiedMessage', {
          count: nodes.length,
        }),
      )
    }, 'copy')

    const cutSelection = action(function cutSelection(): void {
      copySelection()
      removeSelection()
    }, 'cut')

    const pasteClipboard = action(function pasteClipboard(): void {
      if (clipboard.value.length === 0) {
        return
      }
      // 粘贴目标容器：模板编辑态指向模板容器，否则为活动页
      const page = templateEditingPage.value ?? activePage.value
      if (!page) {
        return
      }
      const created: string[] = []
      for (const source of clipboard.value) {
        const clone = cloneElement(source)
        clone.id = createId('el')
        // translateNodePatch：点驱动元素（线）连带平移顶点
        Object.assign(clone, translateNodePatch(clone, 3, 3))
        page.elements.push(clone)
        created.push(clone.id)
      }
      deps.selection.set(created)
      pushHistory()
      toast(
        trans('designer.clipboardStore.selectionPastedMessage', {
          count: created.length,
        }),
        'success',
      )
    }, 'paste')
    return {
      copy: copySelection,
      cut: cutSelection,
      isEmpty: computed(() => clipboard.value.length === 0),
      nodes: clipboard,
      paste: pasteClipboard,
    }
  })()
}
