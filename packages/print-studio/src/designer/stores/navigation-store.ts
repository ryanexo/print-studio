import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createTemplateStore } from './template-store'
import type {
  DialogAbortReason,
  DialogContextHandle,
  EditingContext,
} from './types'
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
  ui: Pick<ReturnType<typeof createUiStore>, 'closeDialog' | 'dialogs'>
}) {
  return defineStore('editor-navigation', () => {
    const contexts = ref<EditingContext[]>([])

    function enterTemplate(id: string): DialogContextHandle | undefined {
      if (!deps.template.get(id) || deps.template.editingId === id) {
        return undefined
      }

      const origin = {
        pageId: deps.scope.active?.id ?? '',
        selectionIds: [...deps.selection.ids],
        templateId: deps.template.editingId,
      }
      const context = deps.ui.dialogs.enterContext()
      contexts.value.push({
        ...origin,
        dialogContextId: context.id,
        targetTemplateId: id,
      })
      deps.template.enterEdit(id)
      return context
    }

    function restoreContext(context: EditingContext): boolean {
      if (context.templateId) {
        if (!deps.template.get(context.templateId)) {
          return false
        }
        deps.template.enterEdit(context.templateId)
      }

      if (!deps.scope.get(context.pageId)) {
        return false
      }

      deps.scope.activate(context.pageId)
      const selectionIds = context.selectionIds.filter((id) => {
        return deps.scope.active?.elements.some((node) => node.id === id)
      })
      deps.selection.set(selectionIds)
      return true
    }

    function returnFromTemplate(): void {
      const context = contexts.value.pop()
      deps.template.exitEdit()
      if (!context) {
        deps.ui.closeDialog()
        return
      }

      const restored = restoreContext(context)
      const completed =
        restored && !!deps.template.get(context.targetTemplateId)
      deps.ui.dialogs.leaveContext(
        context.dialogContextId,
        restored,
        completed
          ? { status: 'confirmed' }
          : { reason: 'invalid-context', status: 'aborted' },
      )
    }

    function reset(reason: DialogAbortReason = 'context-changed'): void {
      contexts.value = []
      deps.ui.dialogs.clear(reason)
    }

    watch(
      () => {
        const context = contexts.value.at(-1)
        return context && !deps.template.get(context.targetTemplateId)
          ? context.dialogContextId
          : undefined
      },
      (id) => {
        if (id !== undefined) {
          returnFromTemplate()
        }
      },
    )

    return { contexts, enterTemplate, reset, returnFromTemplate }
  })()
}
