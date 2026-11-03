<template>
  <aside class="flex w-11 shrink-0 flex-col items-center gap-0.5 border-r border-edge bg-panel py-1.5">
    <button
      v-for="tool in tools"
      :key="tool.id"
      :title="tool.label"
      class="flex h-8 w-8 items-center justify-center rounded-sm"
      :class="store.activeTool === tool.id
        ? 'bg-accent text-white'
        : 'text-ink-dim hover:bg-panel-3 hover:text-ink'"
      @click="store.setTool(tool.id)"
    >
      <icon :name="tool.icon" class="h-[18px] w-[18px]" />
    </button>
  </aside>
</template>

<script setup lang="ts">
import { buildToolList } from '@/designer/tools'
import { useEditorStore } from '@/designer/stores/editor-store'
import Icon from '../../ui/icon.vue'

const store = useEditorStore()
const tools = buildToolList()
</script>
