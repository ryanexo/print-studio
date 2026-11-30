<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, ref } from 'vue'

import type {
  ContextMenuItem,
  MenuItemAction,
} from '../../commands/menu-types'

import logoUrl from '../../../assets/logo.png'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { useZIndex } from '../../../composables/use-z-index'
import { trans } from '../../../locales/runtime'
import { shouldKeepMenuOpen } from '../../commands/menu-interaction'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import Icon from '../ui/icon.vue'
import MenuItems from '../ui/menu-items.vue'
import ThemeSelector from './theme-selector.vue'

/** 内置品牌名，brandName 翻译与之不同即视为被改写 */
const BUILT_IN_BRAND_NAME = 'Print Studio'

const props = defineProps<{
  menus: { icon?: string; items: ContextMenuItem[]; label: string }[]
}>()

/** 品牌名被插件/语言包改写时（白标场景）回退为文字，保持既有覆盖契约 */
const brandNameOverridden = computed(
  () => trans('designer.menuBar.brandName') !== BUILT_IN_BRAND_NAME,
)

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

function onItemClick(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  if (!item.keepOpen) {
    openIndex.value = null
  }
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
    <img
      v-if="!brandNameOverridden"
      data-brand-logo
      :src="logoUrl"
      :alt="trans('app.app.logoAccessibleLabel')"
      class="mr-2 h-5.5 w-5.5 shrink-0 self-center rounded-sm"
    />
    <span
      v-else
      class="mr-2 shrink-0 select-none text-xs font-semibold tracking-wide text-ink"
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
          :data-active="openIndex === index"
          class="flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs"
          :class="
            openIndex === index
              ? 'bg-menu-hover text-menu-foreground'
              : 'text-ink-dim hover:bg-menu-hover hover:text-menu-foreground'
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
          class="fixed min-w-48 rounded-(--studio-menu-radius) border border-edge bg-menu-surface py-1 [box-shadow:var(--td-shadow-2)]"
          :style="{ ...menuStyle, zIndex }"
        >
          <menu-items :items="menu.items" @select="onItemClick" />
        </div>
      </div>
    </div>

    <span
      class="max-w-48 shrink truncate select-none text-compact text-ink-dim/60"
      :title="store.document.data.name"
    >
      {{ store.document.data.name }}
    </span>
    <theme-selector class="ml-2" />
  </div>
</template>

<style scoped>
:global(:root[theme-mode='light'] [data-menu-label]) {
  border-radius: 0;
}
</style>
