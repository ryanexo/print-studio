<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { buildToolList } from '@/designer/tools'

import ToolIcon from '../ui/tool-icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const tools = computed(() => {
  const builtins = buildToolList(ctx.elements).flatMap((tool) => {
    const command = commands.get(`tool.use.${tool.id}`)
    return command ? [{ command, tool }] : []
  })
  const existing = new Set(builtins.map(({ command }) => command.id))
  const extensions = commands.list().flatMap((command) => {
    return command.tool && !existing.has(command.id)
      ? [{ command, tool: command.tool }]
      : []
  })
  return [...builtins, ...extensions]
})
</script>

<template>
  <aside
    class="flex w-11 shrink-0 flex-nowrap flex-col items-center gap-0.5 overflow-hidden border-r border-edge bg-panel py-1.5"
  >
    <button
      v-for="{ command, tool } in tools"
      :key="command.id"
      :data-tutorial="`tool-${tool.id}`"
      type="button"
      class="tool-bar__tool"
      :class="{ 'tool-bar__tool--active': store.view.activeTool === tool.id }"
      :title="tool.label"
      :aria-label="tool.label"
      :aria-pressed="store.view.activeTool === tool.id"
      @click="commands.dispatch(command.id)"
    >
      <tool-icon :name="tool.icon" class="tool-bar__icon" />
    </button>
  </aside>
</template>

<style scoped>
.tool-bar__tool {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 2px;
  background: transparent;
  color: var(--color-ink);
  cursor: pointer;
}

.tool-bar__tool:hover {
  background: var(--color-edge);
  color: var(--color-ink);
}

/* 激活态与 icon-button 的 primary 惯例一致：accent 底 + anti 白字，两主题均可读 */
.tool-bar__tool--active,
.tool-bar__tool--active:hover {
  border-color: transparent;
  background: var(--color-accent);
  color: var(--td-text-color-anti);
}

.tool-bar__tool:focus-visible {
  outline: 1px solid var(--color-ink-dim);
  outline-offset: 1px;
}

.tool-bar__icon {
  width: 20px;
  height: 20px;
}
</style>
