<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watchPostEffect,
} from 'vue'

import type { PluginContext } from '@/designer/plugins/plugin-context'

import { PEN_ELEMENT_TYPE, PEN_TOOL_ID } from './element'
import { penTrans } from './locale'
import PenEditSurface from './pen-edit-surface.vue'
import PenSurface from './pen-surface.vue'

const props = defineProps<{ context: PluginContext }>()
const marker = ref<HTMLElement>()
const surfaces = shallowRef<{ id: string; target: HTMLElement }[]>([])
const active = computed(() => props.context.canvas.activeTool === PEN_TOOL_ID)
const editableNode = computed(() => {
  const canvas = props.context.canvas
  if (canvas.activeTool !== 'select' || canvas.previewing || canvas.panning) {
    return undefined
  }
  const selection = canvas.selection
  const node = selection.length === 1 ? selection[0] : undefined
  return node?.type === PEN_ELEMENT_TYPE && node.visible && !node.locked
    ? node
    : undefined
})
const editPageId = computed(() => {
  return props.context.canvas.pages.find((page) => {
    return page.elements.some((node) => node.id === editableNode.value?.id)
  })?.id
})
let observer: MutationObserver | undefined

function syncSurfaces(): void {
  const root = marker.value?.closest<HTMLElement>('[data-designer-shell]')
  const next = props.context.canvas.pages.flatMap((page) => {
    const target = props.context.canvas.surface(page.id, root ?? undefined)
    return target ? [{ id: page.id, target }] : []
  })
  if (
    next.length === surfaces.value.length &&
    next.every(
      (surface, index) =>
        surface.id === surfaces.value[index].id &&
        surface.target === surfaces.value[index].target,
    )
  ) {
    return
  }
  surfaces.value = next
}

watchPostEffect(() => syncSurfaces())
onMounted(() => {
  const root = marker.value?.closest<HTMLElement>('[data-designer-shell]')
  if (root) {
    observer = new MutationObserver(() => syncSurfaces())
    observer.observe(root, { childList: true, subtree: true })
  }
  syncSurfaces()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <span ref="marker" hidden></span>
  <div v-if="active" class="pen-overlay__help">{{ penTrans('help') }}</div>
  <div v-else-if="editableNode" class="pen-overlay__help">
    {{ penTrans('editHelp') }}
  </div>
  <template v-if="active || editableNode">
    <Teleport
      v-for="surface in surfaces"
      :key="surface.id"
      :to="surface.target"
    >
      <pen-surface
        v-if="active"
        :context="context"
        :page-id="surface.id"
        :surface="surface.target"
      />
      <pen-edit-surface
        v-else-if="editableNode && editPageId === surface.id"
        :key="editableNode.id"
        :context="context"
        :node="editableNode"
        :surface="surface.target"
      />
    </Teleport>
  </template>
</template>

<style scoped>
.pen-overlay__help {
  padding: 4px 12px;
  border-top: 1px solid var(--color-edge);
  color: var(--color-ink-dim);
  font-size: 11px;
}
</style>
