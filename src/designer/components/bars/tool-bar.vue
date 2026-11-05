<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { buildToolList } from '@/designer/tools'

import IconButton from '../../ui/icon-button.vue'

const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const tools = computed(function () {
  return buildToolList(ctx.elements).flatMap(function (tool) {
    const command = commands.get(`tool.use.${tool.id}`)
    return command ? [{ command, tool }] : []
  })
})
</script>

<template>
  <aside
    class="flex w-11 shrink-0 flex-nowrap flex-col items-center gap-0.5 overflow-hidden border-r border-edge bg-panel py-1.5"
  >
    <icon-button
      v-for="{ command, tool } in tools"
      :key="command.id"
      :icon="tool.icon"
      :label="tool.label"
      :active="store.view.activeTool === tool.id"
      class="!h-8 !w-8"
      @click="commands.execute(command.id)"
    />
  </aside>
</template>
