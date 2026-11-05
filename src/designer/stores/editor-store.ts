import { defineStore } from 'pinia'
import { onScopeDispose } from 'vue'

import { createClipboardStore } from './clipboard-store'
import { createDataSourceStore } from './data-source-store'
import { createDocumentStore } from './document-store'
import { createElementStore } from './element-store'
import { createGuideStore } from './guide-store'
import { createHistoryStore } from './history-store'
import { createPageStore } from './page-store'
import { createPluginStore } from './plugin-store'
import { createRepeatGroupStore } from './repeat-group-store'
import { createSelectionStore } from './selection-store'
import { createUiStore } from './ui-store'
import { createViewStore } from './view-store'
import { createZIndexStore } from './z-index-store'

export const useEditorStore = defineStore('editor', () => {
  const ui = createUiStore()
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
  const guide = createGuideStore({ document, history, page })
  const selection = createSelectionStore({ document, guide, page })
  const view = createViewStore({ document, selection })
  const element = createElementStore({ document, history, page, selection, ui })
  const clipboard = createClipboardStore({
    element,
    history,
    page,
    selection,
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
    view.setMarquee(null)
    view.setSnapLines({ h: [], pageId: '', v: [] })
    const activeExists = page.has(page.activeId)
    if (activateFirstPage || !activeExists) {
      page.setActive(document.data.pages[0]?.id ?? '')
    }
  }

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
    plugin,
    repeatGroup,
    selection,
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
