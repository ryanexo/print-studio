<template>
  <div ref="rootRef" class="relative flex h-9 shrink-0 items-center gap-1 border-b border-edge bg-panel px-2">
    <span class="mr-2 select-none text-[12px] font-semibold tracking-wide text-ink">Print Studio</span>
    <div v-for="(menu, index) in menus" :key="menu.label" class="relative">
      <button
        class="rounded-sm px-2 py-1 text-[12px]"
        :class="openIndex === index ? 'bg-panel-3 text-ink' : 'text-ink-dim hover:bg-panel-2 hover:text-ink'"
        @click="toggleMenu(index)"
        @mouseenter="hoverMenu(index)"
      >
        {{ menu.label }}
      </button>
      <div
        v-if="openIndex === index"
        class="absolute left-0 top-full z-50 mt-1 min-w-[190px] rounded-md border border-edge bg-panel-2 py-1 shadow-xl"
      >
        <template v-for="(item, itemIndex) in menu.items" :key="itemIndex">
          <div v-if="item.type === 'divider'" class="my-1 h-px bg-edge"></div>
          <button
            v-else
            class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]"
            :title="item.help"
            :class="[
              item.disabled ? 'cursor-default text-ink-dim/40' : (item.danger ? 'text-danger hover:bg-danger/10' : 'text-ink hover:bg-accent/20'),
            ]"
            :disabled="item.disabled"
            @click="onItemClick(item)"
          >
            <icon v-if="item.icon" :name="item.icon" class="h-3.5 w-3.5 shrink-0" />
            <span v-else class="h-3.5 w-3.5 shrink-0"></span>
            <span class="flex-1">{{ item.label }}</span>
            <span v-if="item.checked !== undefined" class="text-[10px] text-accent">{{ item.checked ? '✓' : '' }}</span>
            <span v-else-if="item.shortcut" class="text-[10px] text-ink-dim/60">{{ item.shortcut }}</span>
          </button>
        </template>
      </div>
    </div>

    <div class="flex-1"></div>
    <span class="select-none text-[11px] text-ink-dim/60">{{ store.document.name }}</span>
  </div>
</template>

<script setup lang="ts">
import type { ContextMenuItem, MenuItemAction } from '@/designer/ui/menu-types'
import { useEditorStore } from '@/designer/stores/editor-store'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '../../ui/icon.vue'

defineProps<{
  menus: { label: string, items: ContextMenuItem[] }[]
}>()

const store = useEditorStore()
const rootRef = ref<HTMLElement | null>(null)
const openIndex = ref<number | null>(null)

function toggleMenu(index: number): void {
  openIndex.value = openIndex.value === index ? null : index
}

function hoverMenu(index: number): void {
  if (openIndex.value !== null) {
    openIndex.value = index
  }
}

function onItemClick(item: MenuItemAction): void {
  if (item.disabled) {
    return
  }
  openIndex.value = null
  item.action()
}

function onGlobalClick(event: MouseEvent): void {
  const root = rootRef.value
  if (root && event.target instanceof Node && root.contains(event.target)) {
    return
  }
  openIndex.value = null
}

/** 菜单打开时 Esc 优先关闭菜单（capture 阶段拦截，避免触发全局“取消选择”命令） */
function onGlobalKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && openIndex.value !== null) {
    event.stopPropagation()
    event.preventDefault()
    openIndex.value = null
  }
}

onMounted(() => {
  window.addEventListener('click', onGlobalClick)
  window.addEventListener('keydown', onGlobalKeyDown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', onGlobalClick)
  window.removeEventListener('keydown', onGlobalKeyDown, true)
})
</script>
