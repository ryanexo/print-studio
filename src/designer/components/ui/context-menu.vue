<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'

import type { MenuItemAction } from '@/designer/commands/menu-types'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { useZIndex } from '@/composables/use-z-index'
import { shouldKeepMenuOpen } from '@/designer/commands/menu-interaction'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from './icon.vue'

const store = useEditorContext().store()
const popupContainer = inject(PopupContainerKey, undefined)
const { isTop, zIndex } = useZIndex(() => store.ui.contextMenu.open)
const VIEWPORT_MARGIN = 8
const menuRef = ref<HTMLElement | null>(null)
useKeyboardShortcuts([{ run: store.ui.closeContextMenu, shortcut: 'Escape' }], {
  enabled: () => store.ui.contextMenu.open && isTop.value,
  target: () => document,
})

const position = computed(() => {
  const menuWidth = 200
  const menuHeight = store.ui.contextMenu.items.length * 30 + 10
  let x = store.ui.contextMenu.x
  let y = store.ui.contextMenu.y
  if (x + menuWidth > window.innerWidth) {
    x = window.innerWidth - menuWidth - VIEWPORT_MARGIN
  }
  if (y + menuHeight > window.innerHeight) {
    y = window.innerHeight - menuHeight - VIEWPORT_MARGIN
  }
  return { x: Math.max(VIEWPORT_MARGIN, x), y: Math.max(VIEWPORT_MARGIN, y) }
})

function menuItemClass(item: MenuItemAction): string {
  if (item.disabled) {
    return 'cursor-not-allowed text-ink-dim/40'
  }
  if (item.danger) {
    return 'text-danger hover:bg-danger/10'
  }
  return 'text-ink hover:bg-accent/20'
}

function onItemClick(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  store.ui.closeContextMenu()
  item.action()
}

function onGlobalPointerDown(event: PointerEvent): void {
  if (shouldKeepMenuOpen(event)) {
    return
  }

  // 菜单内部的按下不关闭菜单。此监听是 capture 阶段，先于菜单的 @pointerdown.stop
  // 执行，若不过滤，菜单项会在随后的 click 派发前随 v-if 一起被移除，点击永远无效
  const menu = menuRef.value
  if (menu && event.target instanceof Node && menu.contains(event.target)) {
    return
  }
  if (store.ui.contextMenu.open) {
    store.ui.closeContextMenu()
  }
}

onMounted(() => {
  window.addEventListener('pointerdown', onGlobalPointerDown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
})
</script>

<template>
  <teleport :to="popupContainer?.() ?? 'body'">
    <div
      v-if="store.ui.contextMenu.open"
      ref="menuRef"
      data-context-menu
      class="fixed min-w-[180px] rounded-[3px] border border-edge bg-panel-2 py-1 shadow-2xl"
      :style="{ left: `${position.x}px`, top: `${position.y}px`, zIndex }"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <template
        v-for="(item, index) in store.ui.contextMenu.items"
        :key="index"
      >
        <div v-if="item.type === 'divider'" class="my-1 h-px bg-edge"></div>
        <button
          v-else
          :data-command="item.commandId"
          class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]"
          :class="menuItemClass(item)"
          :disabled="item.disabled"
          @click="onItemClick(item)"
        >
          <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
          <span class="flex-1">{{ item.label }}</span>
          <!-- 勾选态与顶栏菜单一致：声明了 checked 的条目右侧显示 ✓/空，否则显示快捷键 -->
          <span
            v-if="item.checked !== undefined"
            class="text-[10px] text-accent"
          >
            {{
              item.checked ? trans('designer.contextMenu.checkedIndicator') : ''
            }}
          </span>
          <span v-else-if="item.shortcut" class="text-[10px] text-ink-dim/60">
            {{ item.shortcut }}
          </span>
        </button>
      </template>
    </div>
  </teleport>
</template>
