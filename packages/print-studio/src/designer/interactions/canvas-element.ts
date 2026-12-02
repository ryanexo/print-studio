import { cloneDeep } from 'es-toolkit'

import type { ElementNode } from '../../core/types'
import type { ElementPatch } from '../../designer-types'
import type { EditorStore } from '../stores/editor-store'

import { finishElementCreation } from '../tools'

/** 画布元素的交互式临时编辑会话句柄，支持连续预览更新、取消回滚与提交历史。 */
export interface CanvasElementEdit {
  /** 取消本次编辑，将已修改的属性回滚至编辑开始前的原始状态 */
  cancel(): void
  /** 结束本次编辑；若期间存在属性变更，则向撤销历史提交一条记录 */
  finish(): void
  /** 以临时变更方式更新元素属性；编辑已失效、元素被锁定/隐藏或处于数据预览模式时返回 `false` */
  update(patch: ElementPatch): boolean
}

export function addCanvasElement(
  store: EditorStore,
  type: string,
  patch: Partial<ElementNode>,
  pageId: string,
): void {
  const node = store.element.add(type, cloneDeep(patch), pageId)
  if (node) {
    store.selection.set([node.id])
    finishElementCreation(store, type)
  }
}

export function beginCanvasElementEdit(
  store: EditorStore,
  id: string,
): CanvasElementEdit | undefined {
  const node = store.element.get(id)
  if (
    !node ||
    node.locked ||
    !node.visible ||
    store.view.settings.previewWithData
  ) {
    return undefined
  }
  const original = cloneDeep(node)
  const changedKeys = new Set<keyof ElementPatch>()
  let active = true

  function isCurrentEdit(): boolean {
    return active && store.element.get(id) === node
  }

  function cancel(): void {
    if (isCurrentEdit() && changedKeys.size > 0) {
      const patch = Object.fromEntries(
        [...changedKeys].map((key) => [key, cloneDeep(original[key])]),
      ) as ElementPatch
      store.element.update(id, patch, { transient: true })
    }
    active = false
  }

  return {
    cancel,
    finish() {
      if (isCurrentEdit() && changedKeys.size > 0) {
        store.history.commit()
      }
      active = false
    },
    update(patch) {
      if (
        !isCurrentEdit() ||
        node.locked ||
        !node.visible ||
        store.view.settings.previewWithData
      ) {
        return false
      }
      for (const key of Object.keys(patch) as (keyof ElementPatch)[]) {
        changedKeys.add(key)
      }
      store.element.update(id, cloneDeep(patch), { transient: true })
      return true
    },
  }
}
