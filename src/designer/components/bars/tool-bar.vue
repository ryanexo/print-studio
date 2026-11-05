<script setup lang="ts">
import { useEditorContext } from '@/designer/context/editor-context'
import { buildToolList } from '@/designer/tools'

import Icon from '../../ui/icon.vue'

const store = useEditorContext().store()
const { commands } = useEditorContext()
const tools = buildToolList()
</script>

<template>
  <aside
    class="flex w-11 shrink-0 flex-nowrap flex-col items-center gap-0.5 overflow-hidden border-r border-edge bg-panel py-1.5"
  >
    <button
      v-for="tool in tools"
      :key="tool.id"
      :title="tool.label"
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm"
      :class="
        store.view.activeTool === tool.id
          ? 'border border-edge-2 bg-panel-3 text-ink shadow-inner'
          : 'text-ink-dim hover:bg-panel-2 hover:text-ink'
      "
      @click="commands.execute(`tool.use.${tool.id}`)"
    >
      <icon :name="tool.icon" class="h-[18px] w-[18px]" />
    </button>
  </aside>
</template>
