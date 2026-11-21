import type { Component } from 'vue'

import { computed } from 'vue'

import type { PageNode } from '@/core/types'

import { useEditorContext } from '@/designer/context/editor-context'
import { useElementRegistryQuery } from '@/designer/context/use-element-definition'
import PenEditSurface from '@/designer/pen/pen-edit-surface.vue'
import PenSurface from '@/designer/pen/pen-surface.vue'
import { PEN_ELEMENT_TYPE } from '@/elements/definitions/pen-element'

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
      store.view.spacePanning
    ) {
      return undefined
    }
    const { nodes } = ctx.getSelection()
    const node = nodes.length === 1 ? nodes[0] : undefined
    if (!node?.visible || node.locked) {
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
