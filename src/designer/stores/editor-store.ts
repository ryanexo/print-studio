import { defineStore } from 'pinia'
import { onScopeDispose, watch } from 'vue'

import { createClipboardStore } from './clipboard-store'
import { createDataSourceStore } from './data-source-store'
import { createDocumentStore } from './document-store'
import { createElementStore } from './element-store'
import { createGuideStore } from './guide-store'
import { createHistoryStore } from './history-store'
import { createPageStore } from './page-store'
import { createPanelStore } from './panel-store'
import { createPluginStore } from './plugin-store'
import { createRepeatGroupStore } from './repeat-group-store'
import { createSelectionStore } from './selection-store'
import { createTemplateStore } from './template-store'
import { createUiStore } from './ui-store'
import { createViewStore } from './view-store'
import { createZIndexStore } from './z-index-store'

export const useEditorStore = defineStore('editor', () => {
  const ui = createUiStore()
  const panel = createPanelStore()
  const plugin = createPluginStore()
  const zIndex = createZIndexStore()
  const document = createDocumentStore({
    commitHistory() {
      history.commit()
    },
    resetHistory() {
      history.reset()
    },
    resetSession() {
      resetSession(true)
    },
    ui,
  })
  const history = createHistoryStore({
    document,
    resetSession() {
      resetSession(false)
    },
  })
  const page = createPageStore({ document, history, ui })
  const template = createTemplateStore({ document, history, page, ui })
  const guide = createGuideStore({ document, history, page })
  const selection = createSelectionStore({ document, guide, page, template })
  const view = createViewStore({ document, selection, template })
  const element = createElementStore({
    document,
    history,
    page,
    selection,
    template,
    ui,
  })
  const clipboard = createClipboardStore({
    element,
    history,
    page,
    selection,
    template,
    ui,
  })
  const dataSource = createDataSourceStore({ document, history })
  const repeatGroup = createRepeatGroupStore({
    document,
    element,
    history,
    page,
    selection,
    ui,
  })

  function resetSession(activateFirstPage: boolean): void {
    selection.reset()
    element.cancelDraft()
    template.exitEdit()
    view.setMarquee(null)
    view.setSnapLines({ h: [], pageId: '', v: [] })
    const activeExists = page.has(page.activeId)
    if (activateFirstPage || !activeExists) {
      page.setActive(document.data.pages[0]?.id ?? '')
    }
  }

  // 进出模板编辑清空选区：模板元素仅在编辑态可选中（页面选区不泄漏进模板画布）
  watch(
    () => template.editingId,
    () => {
      selection.set([])
    },
  )

  page.setActive(document.data.pages[0]?.id ?? '')
  history.commit()

  const domains = {
    clipboard,
    dataSource,
    document,
    element,
    guide,
    history,
    page,
    panel,
    plugin,
    repeatGroup,
    selection,
    template,
    ui,
    view,
    zIndex,
  }

  onScopeDispose(() => {
    for (const child of Object.values(domains)) {
      child.$dispose()
    }
  })

  return domains
})

export type EditorStore = ReturnType<typeof useEditorStore>
