<script setup lang="ts">
import { normalizeClass } from 'vue'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { useEditorContext } from '@/designer/context/editor-context'
import { useElementRegistryQuery } from '@/designer/context/use-element-definition'
import { buildToolList } from '@/designer/tools'

import ToolIcon from '../ui/tool-icon.vue'

const bem = useClassPrefix()
const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const tools = useElementRegistryQuery((elements) => {
  const availableTools = buildToolList(elements)
  const builtins = availableTools.flatMap((tool) => {
    const command = commands.get(`tool.use.${tool.id}`)
    return command ? [{ command, tool }] : []
  })
  const availableIds = new Set(availableTools.map((tool) => tool.id))
  const existing = new Set(builtins.map(({ command }) => command.id))
  const extensions = commands.list().flatMap((command) => {
    return command.tool &&
      !existing.has(command.id) &&
      (command.tool.kind !== 'element' || availableIds.has(command.tool.id))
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
      :data-component="
        normalizeClass([
          [{ ['tool-bar__tool--active']: store.view.activeTool === tool.id }],
        ])
      "
      :data-tutorial="`tool-${tool.id}`"
      type="button"
      class="flex items-center justify-center rounded-xs bg-transparent text-ink cursor-pointer [flex:0_0_auto] w-8 h-8 p-0 [border:1px_solid_transparent] focus-visible:[outline:1px_solid_var(--color-ink-dim)] focus-visible:[outline-offset:1px] hover:bg-edge hover:text-ink"
      :class="[
        bem('tool-bar__tool'),
        { [bem('tool-bar__tool--active')]: store.view.activeTool === tool.id },
      ]"
      :title="tool.label"
      :aria-label="tool.label"
      :aria-pressed="store.view.activeTool === tool.id"
      @click="commands.dispatch(command.id)"
    >
      <tool-icon
        data-component="tool-bar__icon"
        :name="tool.icon"
        :class="bem('tool-bar__icon')"
      />
    </button>
  </aside>
</template>

<style scoped>
/* 激活态与 icon-button 的 primary 保持一致。 */
[data-component~='tool-bar__tool--active'],
[data-component~='tool-bar__tool--active']:hover {
  border-color: transparent;
  background: var(--color-accent-solid);
  color: var(--color-on-accent);
}

[data-component~='tool-bar__icon'] {
  width: 20px;
  height: 20px;
}
</style>
