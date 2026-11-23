<script setup lang="ts">
import { normalizeClass } from 'vue'

import type {
  ContextMenuItem,
  MenuItemAction,
} from '@/designer/commands/menu-types'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { trans } from '@/locales/runtime'

import Icon from './icon.vue'

const bem = useClassPrefix()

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
      class="flex items-center gap-2 px-2 py-2 whitespace-nowrap"
      :class="bem('menu-items__segment')"
      data-menu-keep-open
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span>{{ item.label }}</span>
      <div
        class="inline-flex ml-auto p-0.5 border border-edge bg-panel-2 rounded"
        :class="bem('menu-items__segments')"
        role="group"
        :aria-label="item.label"
      >
        <button
          v-for="option in item.items"
          :key="option.commandId"
          :data-component="
            normalizeClass([
              [{ ['menu-items__option--checked']: option.checked }],
            ])
          "
          type="button"
          :data-command="option.commandId"
          :disabled="option.disabled"
          :aria-pressed="option.checked"
          class="rounded-xs text-ink-dim disabled:text-ink-disabled [padding:3px_7px] focus-visible:[outline:2px_solid_var(--color-accent)] focus-visible:[outline-offset:2px] hover:bg-panel-3 hover:text-ink"
          :class="[
            bem('menu-items__option'),
            { [bem('menu-items__option--checked')]: option.checked },
          ]"
          @click="onSelect(option)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>
    <button
      v-else-if="item.type === 'item'"
      data-component="menu-items__item"
      :data-command="item.commandId"
      class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs"
      :class="[bem('menu-items__item'), menuItemClass(item)]"
      :title="item.help"
      :disabled="item.disabled"
      @click="onSelect(item)"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span class="flex-1">{{ item.label }}</span>
      <span
        v-if="item.checked !== undefined"
        data-component="menu-items__check"
        class="text-caption text-accent"
        :class="bem('menu-items__check')"
      >
        {{ item.checked ? trans('designer.menuBar.checkedIndicator') : '' }}
      </span>
      <span
        v-else-if="item.shortcut"
        data-component="menu-items__shortcut"
        class="text-caption text-ink-muted"
        :class="bem('menu-items__shortcut')"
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
[data-component~='menu-items__option--checked'],
[data-component~='menu-items__option--checked']:hover {
  background: var(--color-menu-selected);
  color: var(--color-menu-selected-ink);
}

/* 悬停时勾选和快捷键沿用菜单项前景色。 */
[data-component~='menu-items__item']:not(:disabled):hover
  [data-component~='menu-items__check'],
[data-component~='menu-items__item']:not(:disabled):hover
  [data-component~='menu-items__shortcut'] {
  color: inherit;
}
</style>
