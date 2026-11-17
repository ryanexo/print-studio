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
    // 对齐主题禁用色基准（--td-text-color-disabled = ink-dim 50%）
    return 'cursor-not-allowed text-ink-dim/50'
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
    <div
      v-else-if="item.type === 'segment'"
      class="menu-items__segment"
      :class="MENU_KEEP_OPEN_CLASS"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span>{{ item.label }}</span>
      <div class="menu-items__segments" role="group" :aria-label="item.label">
        <button
          v-for="option in item.items"
          :key="option.commandId"
          type="button"
          :data-command="option.commandId"
          :disabled="option.disabled"
          :aria-pressed="option.checked"
          class="menu-items__option"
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
      class="menu-items__item flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]"
      :class="menuItemClass(item)"
      :title="item.help"
      :disabled="item.disabled"
      @click="onSelect(item)"
    >
      <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
      <span class="flex-1">{{ item.label }}</span>
      <span
        v-if="item.checked !== undefined"
        class="menu-items__check text-[10px] text-accent"
      >
        {{ item.checked ? trans('designer.menuBar.checkedIndicator') : '' }}
      </span>
      <span
        v-else-if="item.shortcut"
        class="menu-items__shortcut text-[10px] text-ink-dim/60"
      >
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
        class="invisible absolute left-full top-0 z-10 min-w-[190px] rounded-[3px] border border-edge bg-panel-2 py-1 shadow-xl group-hover/menu:visible group-has-[:focus-visible]/menu:visible"
      >
        <menu-items :items="item.items" @select="onSelect" />
      </div>
    </div>
  </template>
</template>

<style scoped>
.menu-items__segment {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  white-space: nowrap;
}
.menu-items__segments {
  display: inline-flex;
  margin-left: auto;
  padding: 2px;
  border: 1px solid var(--color-edge);
  border-radius: 4px;
  background: var(--color-panel-3);
}
.menu-items__option {
  padding: 3px 7px;
  border-radius: 2px;
  color: var(--color-ink-dim);
}
.menu-items__option:hover {
  background: var(--color-panel-2);
  color: var(--color-ink);
}
.menu-items__option--checked,
.menu-items__option--checked:hover {
  background: var(--color-accent);
  color: #fff;
}
.menu-items__option:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

/* hover 时按钮底色切换为 accent/danger，自带色值的子元素须同步翻白，
   否则同色叠加不可见（勾选 ✓、快捷键）；禁用项无 hover 底色变化，排除 */
.menu-items__item:not(:disabled):hover .menu-items__check,
.menu-items__item:not(:disabled):hover .menu-items__shortcut {
  color: var(--td-text-color-anti);
}
</style>
