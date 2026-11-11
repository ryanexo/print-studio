<script setup lang="ts">
import type {
  ContextMenuItem,
  MenuItemAction,
} from '@/designer/commands/menu-types'

import { trans } from '@/locales/runtime'

import Icon from './icon.vue'

defineProps<{ items: ContextMenuItem[] }>()
const emit = defineEmits<{ select: [item: MenuItemAction] }>()

function menuItemClass(item: MenuItemAction): string {
  if (item.disabled) {
    return 'cursor-not-allowed text-ink-dim/40'
  }
  if (item.danger) {
    return 'text-danger hover:bg-danger hover:text-white'
  }
  return 'text-ink hover:bg-accent hover:text-white'
}

function onSelect(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  emit('select', item)
}
</script>

<template>
  <template v-for="(item, index) in items" :key="index">
    <div v-if="item.type === 'divider'" class="my-1 h-px bg-edge"></div>
    <button
      v-else-if="item.type === 'item'"
      :data-command="item.commandId"
      class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]"
      :class="menuItemClass(item)"
      :title="item.help"
      :disabled="item.disabled"
      @click="onSelect(item)"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span class="flex-1">{{ item.label }}</span>
      <span v-if="item.checked !== undefined" class="text-[10px] text-accent">
        {{ item.checked ? trans('designer.menuBar.checkedIndicator') : '' }}
      </span>
      <span v-else-if="item.shortcut" class="text-[10px] text-ink-dim/60">
        {{ item.shortcut }}
      </span>
    </button>
    <div v-else class="group/menu relative">
      <button
        class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-ink hover:bg-accent hover:text-white"
        aria-haspopup="true"
      >
        <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
        <span class="flex-1">{{ item.label }}</span>
        <span aria-hidden="true">›</span>
      </button>
      <div
        class="invisible absolute left-full top-0 z-10 min-w-[190px] rounded-[3px] border border-edge bg-panel-2 py-1 shadow-xl group-hover/menu:visible group-focus-within/menu:visible"
      >
        <menu-items :items="item.items" @select="onSelect" />
      </div>
    </div>
  </template>
</template>
