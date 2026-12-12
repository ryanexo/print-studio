import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'

import type { DesignerOptions } from '../../designer-types'
import type { DocumentStoreOptions } from './document-store'

import { trans } from '../../locales/runtime'
import { getErrorRuntime } from '../plugins/error-handling'
import { createTutorialDocument } from '../tutorials/builtins'
import { createCanvasStore } from './canvas-store'
import { createClipboardStore } from './clipboard-store'
import { createConfigStore } from './config-store'
import { createDataSourceStore } from './data-source-store'
import { createDocumentStore } from './document-store'
import { createElementGroupStore } from './element-group-store'
import { createElementStore } from './element-store'
import { createFollowBlockStore } from './follow-block-store'
import { createGuideStore } from './guide-store'
import { createHistoryStore } from './history-store'
import { createLayoutStore } from './layout-store'
import { createNavigationStore } from './navigation-store'
import { createPageStore } from './page-store'
import { createPanelStore } from './panel-store'
import { createPluginStore } from './plugin-store'
import { createRenderingStore } from './rendering-store'
import { createRepeatGroupStore } from './repeat-group-store'
import { createScopeStore } from './scope-store'
import { createSelectionStore } from './selection-store'
import { createTemplateStore } from './template-store'
import { createTutorialStore } from './tutorial-store'
import { createUiStore } from './ui-store'
import { createViewStore } from './view-store'
import { createZIndexStore } from './z-index-store'

/** 聚合 store 接受的文档与默认界面偏好配置。 */
export type EditorStoreOptions = DocumentStoreOptions &
  Pick<DesignerOptions, 'defaultPreferences'>

/**
 * 定义编辑器聚合 store：编辑器全局状态的统一入口。
 *
 * 按领域装配各子 store（文档、页面、元素、参考线、选区、历史等），
 * 子 store 的依赖经明确接口注入；同时协调文档替换与历史恢复时的
 * 交互状态清理（选区、草稿、框选、拖拽参考线等），聚合 store 销毁时
 * 一并销毁全部子 store。
 *
 * 外部统一经 `editor.<领域>.<动作>` 命名空间访问各领域：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.document.data.pages        // 文档数据唯一来源
 * editor.page.add(210, 297)         // 页面操作
 * editor.element.add('text', { x: 10, y: 10 })
 * editor.history.undo()             // 撤销 / 重做
 * ```
 */
export function defineEditorStore(options: EditorStoreOptions = {}) {
  return defineStore('editor', () => {
    const config = createConfigStore()
    const rendering = createRenderingStore({
      config,
      elements: options.elements,
      parsers: options.parsers,
    })
    const ui = createUiStore({
      canRestoreDialog({ dialog, elementId, elementIds = [] }) {
        if (
          dialog.pageId &&
          !scope.get(dialog.pageId) &&
          !page.get(dialog.pageId)
        ) {
          return false
        }
        if (dialog.groupId) {
          if (dialog.name === 'follow' && !followBlock.find(dialog.groupId)) {
            return false
          }
          if (dialog.name === 'repeat' && !repeatGroup.find(dialog.groupId)) {
            return false
          }
        }

        return (
          dialog.name !== 'element' ||
          (elementId === selection.primary?.id &&
            elementIds.length === selection.ids.length &&
            elementIds.every((id) => selection.has(id)))
        )
      },
      capturePreferenceError(error) {
        void (options.errors ?? getErrorRuntime()).capture(error, {
          source: 'ui.preferences',
        })
      },
      defaultThemeMode: options.defaultPreferences?.themeMode,
      getElementId() {
        return selection.primary?.id
      },
      getElementIds() {
        return [...selection.ids]
      },
      persistPreferences: options.persistPreferences,
      preferenceStorage: options.preferenceStorage,
    })
    const panel = createPanelStore(
      options.persistPreferences,
      options.preferenceStorage,
    )
    const plugin = createPluginStore()
    const zIndex = createZIndexStore()
    const document = createDocumentStore({
      ...options,
      beginPreviewHistory() {
        history.beginPreview()
      },
      commitHistory() {
        history.commit()
      },
      finishPreviewHistory(keep) {
        history.finishPreview(keep)
      },
      resetHistory() {
        history.reset()
      },
      resetPreviewSession(restoreDocument) {
        const selectionIds = [...selection.targetIds]
        restoreDocument()
        element.cancelDraft()
        elementGroup.reset()
        view.setMarquee(null)
        view.setDraggingGuide(null)
        view.setSnapLines({ h: [], pageId: '', v: [] })
        selection.setTargets(selectionIds)
      },
      resetSession() {
        resetSession(true)
      },
      ui,
    })
    const history = createHistoryStore({
      applyLayout() {
        layout.apply()
      },
      document,
      resetSession() {
        resetSession(false)
      },
    })
    const layout = createLayoutStore({ document })
    const page = createPageStore({
      document,
      elements: options.elements,
      history,
      ui,
    })
    const template = createTemplateStore({
      document,
      elements: options.elements,
      history,
      page,
      ui,
    })
    const scope = createScopeStore([
      {
        activate: template.activatePage,
        resolve() {
          if (!template.editingTemplate) {
            return undefined
          }
          return {
            activeId: template.editingPage?.id ?? '',
            id: template.editingTemplate.id,
            layoutMode: 'horizontal',
            pages: template.editingPages,
          }
        },
        updatePage: template.updatePage,
      },
      {
        activate: page.setActive,
        resolve() {
          return { activeId: page.activeId, id: 'document', pages: page.list }
        },
        updatePage: page.update,
      },
    ])
    const guide = createGuideStore({ history, scope })
    const selection = createSelectionStore({
      document,
      elements: options.elements,
      guide,
      scope,
    })
    const view = createViewStore({
      persistPreferences: options.persistPreferences,
      preferenceStorage: options.preferenceStorage,
      scope,
      selection,
    })
    const element = createElementStore({
      document,
      elements: options.elements,
      history,
      layout,
      scope,
      selection,
      ui,
    })
    const clipboard = createClipboardStore({
      document,
      element,
      elements: options.elements,
      history,
      layout,
      scope,
      selection,
      ui,
      view,
    })
    const dataSource = createDataSourceStore({ document, history })
    const followBlock = createFollowBlockStore({
      document,
      elements: options.elements,
      history,
      selection,
      ui,
    })
    const repeatGroup = createRepeatGroupStore({
      document,
      element,
      history,
      page,
      selection,
      ui,
    })
    const elementGroup = createElementGroupStore({
      document,
      element,
      followBlock,
      history,
      repeatGroup,
      scope,
      selection,
      ui,
    })
    const canvas = createCanvasStore({
      document,
      elements: options.elements,
      repeatGroup,
      scope,
      selection,
      template,
      view,
    })

    const navigation = createNavigationStore({
      scope,
      selection,
      template,
      ui,
    })

    const tutorialSession = ref<null | ReturnType<
      typeof captureTutorialSession
    >>(null)
    const tutorial = createTutorialStore({
      beginSession() {
        if (document.saving) {
          ui.toast(trans('designer.tutorial.waitForSave'))
          return false
        }
        tutorialSession.value = captureTutorialSession()
        history.beginTemporary()
        document.beginTemporary(createTutorialDocument())
        view.setTool('select')
        return true
      },
      dataSource,
      document,
      element,
      finishSession(keep) {
        document.finishTemporary(keep)
        history.finishTemporary(keep)
        const session = tutorialSession.value
        if (!keep && session) {
          page.setActive(session.pageId)
          if (session.templateId) {
            template.enterEdit(session.templateId)
            scope.activate(session.scopePageId)
          }
          selection.set(session.selectionIds)
          view.setTool(session.tool)
          view.setZoom(session.zoom)
          view.setScrollPos(session.scroll)
        }
        tutorialSession.value = null
      },
      followBlock,
      page,
      template,
      ui,
      view,
    })

    function captureTutorialSession() {
      return {
        pageId: page.activeId,
        scopePageId: scope.active.id,
        scroll: { ...view.scrollPos },
        selectionIds: [...selection.ids],
        templateId: template.editingId,
        tool: view.activeTool,
        zoom: view.zoom,
      }
    }

    function resetSession(activateFirstPage: boolean): void {
      if (activateFirstPage) {
        navigation.reset('document-changed')
      }

      const templateId = template.editingId
      const scopePageId = scope.active?.id

      selection.reset()
      element.cancelDraft()
      elementGroup.reset()
      template.exitEdit()
      if (!activateFirstPage && navigation.contexts.length > 0 && templateId) {
        template.enterEdit(templateId)
        if (scopePageId) {
          scope.activate(scopePageId)
        }
      }

      view.setMarquee(null)
      view.setDraggingGuide(null)
      view.setSnapLines({ h: [], pageId: '', v: [] })
      const activeExists = page.has(page.activeId)
      if (activateFirstPage || !activeExists) {
        page.setActive(document.data.pages[0]?.id ?? '')
      }
    }

    // 进出模板编辑清空选区：模板元素仅在编辑态可选中（页面选区不泄漏进模板画布）
    watch(
      () => [scope.id, ...scope.pages.map((page) => page.id)],
      () => {
        selection.reset()
        elementGroup.clearIsolation()
        element.cancelDraft()
        view.setMarquee(null)
        view.setDraggingGuide(null)
        view.setSnapLines({ h: [], pageId: '', v: [] })
      },
      { flush: 'sync' },
    )

    watch(
      () => document.data.pages.map((page) => page.id),
      (ids, previousIds) => {
        const moved = ids.filter((id, index) => {
          const previousIndex = previousIds.indexOf(id)
          return previousIndex !== index
        })
        if (moved.length > 0) {
          template.syncPageDimensions(moved)
        }
      },
      { flush: 'sync' },
    )

    page.setActive(document.data.pages[0]?.id ?? '')
    history.commit()

    const domains = {
      canvas,
      clipboard,
      config,
      dataSource,
      document,
      element,
      elementGroup,
      followBlock,
      guide,
      history,
      layout,
      navigation,
      page,
      panel,
      plugin,
      rendering,
      repeatGroup,
      scope,
      selection,
      template,
      tutorial,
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
}

/** 默认配置的编辑器聚合 store：组件与上下文经它访问全部领域状态。 */
export const useEditorStore = defineEditorStore()

/** 编辑器聚合 store 的实例类型。 */
export type EditorStore = ReturnType<typeof useEditorStore>
