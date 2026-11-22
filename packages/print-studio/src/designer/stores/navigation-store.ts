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

/**
 * 跨画布导航 store：进入模板编辑并保留来源上下文，退出时恢复。
 *
 * 职责：
 * - `enterTemplate(id)`：进入模板编辑，快照当前页面、选区与所属模板，并在对话框栈上开启编辑上下文；
 * - `returnFromTemplate()`：退出模板编辑，恢复来源页面与选区，并按恢复结果结束对话框上下文；
 * - `reset(reason)`：清空导航链并中止全部关联对话框会话；
 * - 目标模板被删除时自动返回来源上下文。
 *
 * 经聚合入口装配依赖，通过 `store.navigation.*` 命名空间访问。
 *
 * @example
 * ```ts
 * const handle = store.navigation.enterTemplate(templateId)
 * // 模板编辑会话结束后：
 * store.navigation.returnFromTemplate()
 * const result = await handle.result
 * ```
 */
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
    /** 模板编辑导航链：每次进入模板压入一份来源上下文快照，退出时弹出。 */
    const contexts = ref<EditingContext[]>([])

    /**
     * 进入模板编辑。
     *
     * 记录当前活动页、选区与所属模板作为来源快照，并在对话框栈上开启编辑上下文；
     * 模板不存在或已处于该模板的编辑态时返回 `undefined`。
     *
     * @returns 编辑上下文句柄，其 `result` 在 `returnFromTemplate()` 后以恢复结果完成。
     */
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

    /** 恢复来源上下文：回到原模板（如有）与活动页，并过滤已失效的选区；模板或页面已删除时返回 `false`。 */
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

    /**
     * 退出模板编辑并返回来源上下文。
     *
     * 结束对应的对话框上下文：成功恢复且目标模板仍存在时结果为 `confirmed`，
     * 否则为带 `invalid-context` 原因的 `aborted`。
     */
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

    /** 清空模板导航链，并按给定原因中止全部对话框会话。 */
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
