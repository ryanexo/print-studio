<script setup lang="ts">
import { useEditorContext } from '@/designer/context/editor-context'
import { buildToolList } from '@/designer/tools'

import IconButton from '../../ui/icon-button.vue'

const store = useEditorContext().store()
const { commands } = useEditorContext()
const tools = buildToolList()
</script>

<template>
  <aside
    class="flex w-11 shrink-0 flex-nowrap flex-col items-center gap-0.5 overflow-hidden border-r border-edge bg-panel py-1.5"
  >
    <icon-button
      v-for="tool in tools"
      :key="tool.id"
      :icon="tool.icon"
      :label="tool.label"
      :active="store.view.activeTool === tool.id"
      class="!h-8 !w-8"
      @click="commands.execute(`tool.use.${tool.id}`)"
    />
  </aside>
</template>
