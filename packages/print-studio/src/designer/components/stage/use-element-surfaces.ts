import type { Component } from 'vue'

import { computed } from 'vue'

import type { PageNode } from '../../../core/types'

import { PEN_ELEMENT_TYPE } from '../../../elements/definitions/pen-element'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import PenEditSurface from '../../pen/pen-edit-surface.vue'
import PenSurface from '../../pen/pen-surface.vue'

const surfaces = new Map<string, { create?: Component; edit?: Component }>([
  [PEN_ELEMENT_TYPE, { create: PenSurface, edit: PenEditSurface }],
])

export function useElementSurfaces(getPage: () => PageNode) {
  const ctx = useEditorContext()
  const store = ctx.store()
  const creationSurface = useElementRegistryQuery((elements) => {
    const tool = store.view.activeTool
    if (!tool.startsWith('element:')) {
      return undefined
    }
    const type = tool.slice('element:'.length)
    const component = surfaces.get(type)?.create
    if (component && elements.getCreatable(type)) {
      return { component, type }
    }
    return undefined
  })
  const editSurface = computed(() => {
    if (
      store.view.activeTool !== 'select' ||
      store.view.settings.previewWithData ||
      store.view.spacePanning ||
      store.selection.groups.length > 0
    ) {
      return undefined
    }
    const node = store.selection.single
    if (
      !node ||
      !store.selection.isVisible(node) ||
      store.selection.isLocked(node) ||
      (store.elementGroup.isolatedIds &&
        !store.elementGroup.isolatedIds.has(node.id))
    ) {
      return undefined
    }
    const component = surfaces.get(node.type)?.edit
    if (component && store.element.find(node.id)?.page.id === getPage().id) {
      return { component, node }
    }
    return undefined
  })
  return { creationSurface, editSurface }
}
