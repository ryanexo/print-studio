<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'

import type { WorkspaceCommandId } from '../../services/commands'

/** 折叠侧栏的子导航弹层，负责弹层生命周期和键盘焦点。 */
const props = defineProps<{
  active: string
  disabled: boolean
  items: { id: WorkspaceCommandId; label: string }[]
  label: string
}>()
const emit = defineEmits<{ select: [command: WorkspaceCommandId] }>()
const menuId = useId()
const menuVisible = ref(false)
const menu = ref<HTMLElement>()
let menuFocusFrame = 0
let menuTrigger: HTMLElement | undefined

/** 切换折叠侧栏的任务菜单。 */
function openMenu(event: MouseEvent): void {
  event.stopPropagation()
  if (event.currentTarget instanceof HTMLElement) {
    menuTrigger = event.currentTarget
  }
  menuVisible.value = !menuVisible.value
}

/** 响应弹层的外部关闭事件。 */
function changeMenuVisibility(visible: boolean): void {
  if (!visible) {
    closeMenu()
  }
}
/** 记录弹层并在内容可见后聚焦第一个入口。 */
function setMenu(element: unknown): void {
  cancelAnimationFrame(menuFocusFrame)
  menu.value = element instanceof HTMLElement ? element : undefined
  if (menu.value) {
    const popup = menu.value
    let attempts = 0
    const focusWhenReady = () => {
      if (!menuVisible.value || menu.value !== popup) {
        return
      }
      const button = popup.querySelector<HTMLButtonElement>('button')
      button?.focus()
      if (document.activeElement !== button && attempts++ < 60) {
        menuFocusFrame = requestAnimationFrame(focusWhenReady)
      }
    }
    menuFocusFrame = requestAnimationFrame(focusWhenReady)
  }
}

/** 关闭任务页面菜单，并按需恢复触发按钮的焦点。 */
function closeMenu(restoreFocus = false): void {
  menuVisible.value = false
  if (restoreFocus) {
    menuTrigger?.focus()
  }
}

/** 在任务页面菜单中切换焦点或关闭菜单。 */
function handleMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeMenu(true)
    return
  }
  if (event.key === 'Tab') {
    closeMenu(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'End', 'Home'].includes(event.key)) {
    return
  }
  const buttons = Array.from(menu.value?.querySelectorAll('button') ?? [])
  if (!buttons.length) {
    return
  }
  const index = buttons.findIndex((button) => button === document.activeElement)
  let next = event.key === 'ArrowUp' ? buttons.length - 1 : 0
  if (index !== -1) {
    const offset = event.key === 'ArrowDown' ? 1 : -1
    next = (index + offset + buttons.length) % buttons.length
  }
  if (event.key === 'Home') {
    next = 0
  }
  if (event.key === 'End') {
    next = buttons.length - 1
  }
  event.preventDefault()
  buttons[next]?.focus()
}

/** 关闭菜单后执行导航命令。 */
function selectJobPage(command: WorkspaceCommandId): void {
  closeMenu(true)
  emit('select', command)
}

/** 指针或键盘将焦点移到菜单之外时收起弹层。 */
function onFocusOut(event: FocusEvent): void {
  if (
    event.relatedTarget instanceof Node &&
    menu.value?.contains(event.relatedTarget)
  ) {
    return
  }
  if (event.relatedTarget) {
    closeMenu()
  }
}

/** 在展开模式下将点击交还给原导航按钮。 */
function activate(event: MouseEvent, navigate: () => void): void {
  if (props.disabled) {
    navigate()
    return
  }
  openMenu(event)
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) {
      closeMenu()
    }
  },
)
onBeforeUnmount(() => cancelAnimationFrame(menuFocusFrame))
</script>

<template>
  <t-popup
    :visible="!disabled && menuVisible"
    :disabled="disabled"
    trigger="click"
    placement="right-top"
    :show-arrow="false"
    destroy-on-close
    :overlay-inner-style="{ padding: '4px' }"
    @visible-change="changeMenuVisibility"
  >
    <slot :activate="activate" :expanded="menuVisible" :menu-id="menuId" />
    <template #content>
      <div
        v-if="menuVisible"
        :id="menuId"
        :ref="setMenu"
        role="menu"
        :aria-label="label"
        class="grid min-w-40"
        @keydown="handleMenuKeydown"
        @focusout="onFocusOut"
      >
        <t-button
          v-for="child in items"
          :key="child.id"
          role="menuitem"
          tabindex="-1"
          :aria-current="active === child.id ? 'page' : undefined"
          :data-active="active === child.id || undefined"
          class="w-full justify-start! text-left"
          :theme="active === child.id ? 'primary' : 'default'"
          variant="text"
          @click="selectJobPage(child.id)"
        >
          {{ child.label }}
        </t-button>
      </div>
    </template>
  </t-popup>
</template>
