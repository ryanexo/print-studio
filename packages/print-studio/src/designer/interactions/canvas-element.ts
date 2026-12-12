import { cloneDeep } from 'es-toolkit'

import type { ElementNode } from '../../core/types'
import type { ElementPatch } from '../../designer-types'
import type { EditorStore } from '../stores/editor-store'
import type { CanvasElementEdit } from './canvas-element-edit'

import { finishElementCreation } from '../tools'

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
    store.selection.isLocked(node) ||
    !store.selection.isVisible(node) ||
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
        store.selection.isLocked(node) ||
        !store.selection.isVisible(node) ||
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
