<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { ref } from 'vue'

import type {
  ContextMenuItem,
  MenuItemAction,
} from '@/designer/commands/menu-types'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { useZIndex } from '@/composables/use-z-index'
import { shouldKeepMenuOpen } from '@/designer/commands/menu-interaction'
import { useRestoredUiState } from '@/designer/composables/use-restored-ui-state'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

const props = defineProps<{
  menus: { icon?: string; items: ContextMenuItem[]; label: string }[]
}>()

const store = useEditorContext().store()
const menuGroupEls = ref<HTMLElement[]>([])
const openIndex = ref<null | number>(null)
const { isTop, zIndex } = useZIndex(() => openIndex.value !== null)
const menuBtnEls = ref<HTMLElement[]>([])
/** 下拉面板 fixed 定位：锚定触发按钮的视口坐标（按钮在 overflow-hidden 裁剪区内，下拉须脱离） */
const menuStyle = ref<{ left: string; top: string }>({
  left: '0px',
  top: '0px',
})
function closeMenu(): void {
  openIndex.value = null
}

function setMenuBtnEl(index: number, el: unknown): void {
  menuBtnEls.value[index] = el as HTMLElement
}

function syncMenuStyle(index: number): void {
  const el = menuBtnEls.value[index]
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  menuStyle.value = {
    left: `${Math.round(rect.left)}px`,
    top: `${Math.round(rect.bottom) + 4}px`,
  }
}

function toggleMenu(index: number): void {
  if (openIndex.value === index) {
    openIndex.value = null
    return
  }
  openIndex.value = index
  syncMenuStyle(index)
}

function hoverMenu(index: number): void {
  if (openIndex.value !== null && openIndex.value !== index) {
    openIndex.value = index
    syncMenuStyle(index)
  }
}

function menuItemClass(item: MenuItemAction): string {
  if (item.disabled) {
    return 'cursor-not-allowed text-ink-dim/40'
  }

  if (item.danger) {
    return 'text-danger hover:bg-danger hover:text-white'
  }

  return 'text-ink hover:bg-accent hover:text-white'
}

function onItemClick(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  openIndex.value = null
  item.action()
}

function onGlobalClick(event: MouseEvent): void {
  if (shouldKeepMenuOpen(event)) {
    return
  }

  const eventPath = event.composedPath()
  if (menuGroupEls.value.some((element) => eventPath.includes(element))) {
    return
  }

  closeMenu()
}

useRestoredUiState('menu', (label) => {
  const index = props.menus.findIndex((menu) => menu.label === label)
  openIndex.value = index < 0 ? null : index
  if (index >= 0) {
    syncMenuStyle(index)
  }
})

useKeyboardShortcuts([{ run: closeMenu, shortcut: 'Escape' }], {
  enabled: () => openIndex.value !== null && isTop.value,
  target: () => document,
})
useEventListener(window, 'click', onGlobalClick, { capture: true })
</script>

<template>
  <div
    class="relative flex h-9 shrink-0 items-center gap-1 border-b border-edge bg-app px-2"
  >
    <span
      class="mr-2 shrink-0 select-none text-[12px] font-semibold tracking-wide text-ink"
    >
      {{ trans('designer.menuBar.brandName') }}
    </span>
    <!-- 菜单区：宽度不足时在此裁剪（clip），右侧文档名保持可见 -->
    <div
      class="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-hidden"
    >
      <div
        v-for="(menu, index) in menus"
        :key="menu.label"
        ref="menuGroupEls"
        class="relative shrink-0"
      >
        <button
          :ref="(el) => setMenuBtnEl(index, el)"
          :data-menu-label="menu.label"
          class="flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px]"
          :class="
            openIndex === index
              ? 'bg-panel-3 text-ink'
              : 'text-ink-dim hover:bg-panel-2 hover:text-ink'
          "
          @click="toggleMenu(index)"
          @mouseenter="hoverMenu(index)"
        >
          <icon :name="menu.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
          {{ menu.label }}
        </button>
        <!-- fixed 定位：脱离外层 overflow-hidden 裁剪上下文，按按钮位置弹出 -->
        <div
          v-if="openIndex === index"
          class="fixed min-w-[190px] rounded-[3px] border border-edge bg-panel-2 py-1 shadow-xl"
          :style="{ ...menuStyle, zIndex }"
        >
          <template v-for="(item, itemIndex) in menu.items" :key="itemIndex">
            <div v-if="item.type === 'divider'" class="my-1 h-px bg-edge"></div>
            <button
              v-else
              :data-command="item.commandId"
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]"
              :title="item.help"
              :class="menuItemClass(item)"
              :disabled="item.disabled"
              @click="onItemClick(item)"
            >
              <icon :name="item.icon ?? 'dots'" class="h-3.5 w-3.5 shrink-0" />
              <span class="flex-1">{{ item.label }}</span>
              <span
                v-if="item.checked !== undefined"
                class="text-[10px] text-accent"
              >
                {{
                  item.checked ? trans('designer.menuBar.checkedIndicator') : ''
                }}
              </span>
              <span
                v-else-if="item.shortcut"
                class="text-[10px] text-ink-dim/60"
              >
                {{ item.shortcut }}
              </span>
            </button>
          </template>
        </div>
      </div>
    </div>

    <span class="shrink-0 select-none text-[11px] text-ink-dim/60">
      {{ store.document.data.name }}
    </span>
  </div>
</template>
