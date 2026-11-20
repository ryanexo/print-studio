<script setup lang="ts">
import type {
  ContextMenuItem,
  MenuItemAction,
} from '@/designer/commands/menu-types'

import { MENU_KEEP_OPEN_CLASS } from '@/designer/commands/menu-interaction'
import { trans } from '@/locales/runtime'

import Icon from './icon.vue'

defineProps<{ items: ContextMenuItem[] }>()
const emit = defineEmits<{ select: [item: MenuItemAction] }>()

function menuItemClass(item: MenuItemAction): string {
  if (item.disabled) {
    return 'cursor-not-allowed text-(--td-text-color-disabled)'
  }
  if (item.danger) {
    return 'text-danger hover:bg-menu-danger-hover hover:text-menu-danger-ink'
  }
  return 'text-ink hover:bg-menu-hover hover:text-menu-foreground'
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
    <div
      v-else-if="item.type === 'segment'"
      class="menu-items__segment flex items-center gap-2 px-2 py-2 whitespace-nowrap"
      :class="MENU_KEEP_OPEN_CLASS"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span>{{ item.label }}</span>
      <div
        class="menu-items__segments inline-flex ml-auto p-0.5 border border-edge bg-panel-3 rounded"
        role="group"
        :aria-label="item.label"
      >
        <button
          v-for="option in item.items"
          :key="option.commandId"
          type="button"
          :data-command="option.commandId"
          :disabled="option.disabled"
          :aria-pressed="option.checked"
          class="menu-items__option rounded-xs text-ink-dim disabled:text-ink-disabled [padding:3px_7px] focus-visible:[outline:2px_solid_var(--color-accent)] focus-visible:[outline-offset:2px] hover:bg-panel-2 hover:text-ink"
          :class="{ 'menu-items__option--checked': option.checked }"
          @click="onSelect(option)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>
    <button
      v-else-if="item.type === 'item'"
      :data-command="item.commandId"
      class="menu-items__item flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs"
      :class="menuItemClass(item)"
      :title="item.help"
      :disabled="item.disabled"
      @click="onSelect(item)"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span class="flex-1">{{ item.label }}</span>
      <span
        v-if="item.checked !== undefined"
        class="menu-items__check text-caption text-accent"
      >
        {{ item.checked ? trans('designer.menuBar.checkedIndicator') : '' }}
      </span>
      <span
        v-else-if="item.shortcut"
        class="menu-items__shortcut text-caption text-ink-muted"
      >
        {{ item.shortcut }}
      </span>
    </button>
    <div v-else class="group/menu relative">
      <button
        class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink hover:bg-menu-hover hover:text-menu-foreground"
        aria-haspopup="true"
      >
        <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
        <span class="flex-1">{{ item.label }}</span>
        <span aria-hidden="true">›</span>
      </button>
      <div
        class="invisible absolute left-full top-0 z-10 min-w-48 rounded-(--studio-menu-radius) border border-edge bg-menu-surface py-1 [box-shadow:var(--td-shadow-2)] group-hover/menu:visible group-has-[:focus-visible]/menu:visible"
      >
        <menu-items :items="item.items" @select="onSelect" />
      </div>
    </div>
  </template>
</template>

<style scoped>
.menu-items__option--checked,
.menu-items__option--checked:hover {
  background: var(--color-menu-selected);
  color: var(--color-menu-selected-ink);
}

/* 悬停时勾选和快捷键沿用菜单项前景色。 */
.menu-items__item:not(:disabled):hover .menu-items__check,
.menu-items__item:not(:disabled):hover .menu-items__shortcut {
  color: inherit;
}
</style>
