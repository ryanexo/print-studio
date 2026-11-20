import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createTemplateStore } from './template-store'
import type { EditingContext } from './types'
import type { createUiStore } from './ui-store'

export function createNavigationStore(deps: {
  scope: Pick<
    ReturnType<typeof createScopeStore>,
    'activate' | 'active' | 'get'
  >
  selection: Pick<ReturnType<typeof createSelectionStore>, 'ids' | 'set'>
  template: Pick<
    ReturnType<typeof createTemplateStore>,
    'editingId' | 'enterEdit' | 'exitEdit' | 'get'
  >
  ui: Pick<
    ReturnType<typeof createUiStore>,
    | 'clearSuspendedDialogs'
    | 'closeDialog'
    | 'discardSuspendedDialog'
    | 'resumeDialog'
    | 'suspendDialog'
  >
}) {
  return defineStore('editor-navigation', () => {
    const contexts = ref<EditingContext[]>([])

    function enterTemplate(id: string): void {
      if (!deps.template.get(id) || deps.template.editingId === id) {
        return
      }

      contexts.value.push({
        dialogSessionId: deps.ui.suspendDialog(),
        pageId: deps.scope.active?.id ?? '',
        selectionIds: [...deps.selection.ids],
        templateId: deps.template.editingId,
      })
      deps.template.enterEdit(id)
    }

    function returnFromTemplate(): void {
      const context = contexts.value.pop()
      deps.ui.closeDialog()
      deps.template.exitEdit()
      if (!context) {
        return
      }

      if (context.templateId) {
        if (!deps.template.get(context.templateId)) {
          if (context.dialogSessionId !== undefined) {
            deps.ui.discardSuspendedDialog(context.dialogSessionId)
          }
          return
        }
        deps.template.enterEdit(context.templateId)
      }

      if (!deps.scope.get(context.pageId)) {
        if (context.dialogSessionId !== undefined) {
          deps.ui.discardSuspendedDialog(context.dialogSessionId)
        }
        return
      }

      deps.scope.activate(context.pageId)
      const selectionIds = context.selectionIds.filter((id) => {
        return deps.scope.active?.elements.some((node) => node.id === id)
      })
      deps.selection.set(selectionIds)
      if (context.dialogSessionId !== undefined) {
        deps.ui.resumeDialog(context.dialogSessionId)
      }
    }

    function reset(): void {
      contexts.value = []
      deps.ui.clearSuspendedDialogs()
    }

    return { contexts, enterTemplate, reset, returnFromTemplate }
  })()
}
