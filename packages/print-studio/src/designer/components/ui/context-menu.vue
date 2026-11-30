<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'

import type { MenuItemAction } from '../../commands/menu-types'

import { PopupContainerKey } from '../../../components/popup-layer/container'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { useZIndex } from '../../../composables/use-z-index'
import { shouldKeepMenuOpen } from '../../commands/menu-interaction'
import { useEditorContext } from '../../context/editor-context'
import MenuItems from './menu-items.vue'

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

function onItemClick(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  if (!item.keepOpen) {
    store.ui.closeContextMenu()
  }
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
      class="fixed min-w-45 rounded-(--studio-menu-radius) border border-edge bg-menu-surface py-1 [box-shadow:var(--td-shadow-2)]"
      :style="{ left: `${position.x}px`, top: `${position.y}px`, zIndex }"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <menu-items :items="store.ui.contextMenu.items" @select="onItemClick" />
    </div>
  </teleport>
</template>
