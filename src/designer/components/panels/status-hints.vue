<script setup lang="ts">
import { computed } from 'vue'

import type { PluginToolHint } from '@/designer/plugins/plugin-context'

import { isPointNode } from '@/core/geometry'
import { useEditorContext } from '@/designer/context/editor-context'
import { findToolById } from '@/designer/tools'
import { trans } from '@/locales/runtime'

const context = useEditorContext()
const store = context.store()
const activeTool = computed(() => {
  return findToolById(store.view.activeTool, context.elements)
})
const hint = computed(() => {
  for (const entry of context.extensions.list<PluginToolHint>(
    'designer.tool.hint',
  )) {
    const override = entry.value()
    if (override !== undefined) {
      return override
    }
  }

  if (activeTool.value?.kind === 'hand' || store.view.spacePanning) {
    return trans('designer.optionsBar.panHint')
  }
  if (activeTool.value?.kind === 'element') {
    const tool = activeTool.value
    return (
      tool.hints?.create ??
      trans(
        store.view.settings.clickToCreate
          ? 'designer.optionsBar.continuousPlacementHint'
          : 'designer.optionsBar.drawingHint',
        {
          toolName:
            context.elements.get(tool.elementType ?? '')?.label ?? tool.label,
        },
      )
    )
  }
  if (activeTool.value?.kind !== 'select') {
    return ''
  }

  return getSelectionHint()
})

function getSelectionHint(): string {
  const selection = store.selection.nodes
  if (selection.length === 0) {
    return ''
  }
  if (selection.every((node) => node.locked)) {
    return trans('designer.statusHints.lockedSelection')
  }
  if (selection.length > 1) {
    return trans('designer.statusHints.multipleSelection')
  }
  const node = selection[0]
  const definition = context.elements.get(node.type)
  const toolHint = findToolById(`element:${node.type}`, context.elements)?.hints
    ?.edit
  if (
    toolHint !== undefined &&
    node.visible &&
    !store.view.settings.previewWithData
  ) {
    return toolHint
  }
  const selectionHint = trans(
    isPointNode(node)
      ? 'designer.statusHints.pointSelection'
      : 'designer.statusHints.selection',
  )
  if (
    definition?.inlineEditable &&
    definition.inlineEditable.enabled?.(node) !== false &&
    !store.view.settings.previewWithData
  ) {
    return `${selectionHint} ${trans('designer.statusHints.inlineEdit')}`
  }
  return selectionHint
}
</script>

<template>
  <span v-if="hint" class="min-w-0 truncate" :title="hint">{{ hint }}</span>
</template>
