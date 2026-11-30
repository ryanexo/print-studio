<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, nextTick, ref } from 'vue'

import type { MenuItemAction } from '../../commands/menu-types'

import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { useZIndex } from '../../../composables/use-z-index'
import { trans } from '../../../locales/runtime'
import { toMenuItem } from '../../commands/menu-adapter'
import {
  THEME_COMMANDS,
  themeCommandId,
} from '../../config/theme-commands'
import { useEditorContext } from '../../context/editor-context'
import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const open = ref(false)
const { isTop, zIndex } = useZIndex(open)
const options = computed(() => {
  return THEME_COMMANDS.flatMap(({ mode }) => {
    const command = ctx.commands.get(themeCommandId(mode))
    if (!command) {
      return []
    }
    return [
      toMenuItem(command, (id, ...args) => {
        void ctx.commands.dispatch(id, ...args)
      }),
    ]
  })
})
const selected = computed(() => options.value.find((option) => option.checked))
const themeLabel = computed(() => trans('designer.theme.groupLabel'))
const triggerLabel = computed(() => {
  return selected.value
    ? `${themeLabel.value}: ${selected.value.label}`
    : themeLabel.value
})

function close(): void {
  open.value = false
}

function closeAndFocus(): void {
  close()
  trigger.value?.focus()
}

async function openMenu(position: 'first' | 'last' = 'first'): Promise<void> {
  open.value = true
  await nextTick()
  focusOption(position)
}

function toggleMenu(): void {
  if (open.value) {
    closeAndFocus()
    return
  }

  void openMenu()
}

function focusOption(position: 'first' | 'last' | 'next' | 'previous'): void {
  const buttons = menu.value?.querySelectorAll<HTMLButtonElement>(
    '[role="menuitemradio"]:not(:disabled)',
  )
  if (!buttons?.length) {
    return
  }

  const current = [...buttons].findIndex(
    (button) => button === document.activeElement,
  )
  switch (position) {
    case 'first':
      buttons[0].focus()
      break
    case 'last':
      buttons[buttons.length - 1].focus()
      break
    case 'next':
      buttons[(current + 1) % buttons.length].focus()
      break
    case 'previous':
      buttons[
        (Math.max(current, 0) - 1 + buttons.length) % buttons.length
      ].focus()
      break
  }
}

function selectOption(option: MenuItemAction): void {
  if (option.disabled) {
    return
  }

  closeAndFocus()
  option.action()
}

function keepSpaceLocal(event: KeyboardEvent): void {
  event.stopPropagation()
}

function onFocusOut(event: FocusEvent): void {
  if (
    event.relatedTarget instanceof Node &&
    root.value?.contains(event.relatedTarget)
  ) {
    return
  }

  close()
}

function onGlobalClick(event: MouseEvent): void {
  if (root.value && !event.composedPath().includes(root.value)) {
    close()
  }
}

useKeyboardShortcuts(
  [
    { run: () => void openMenu('first'), shortcut: 'ArrowDown' },
    { run: () => void openMenu('last'), shortcut: 'ArrowUp' },
    { preventDefault: false, run: keepSpaceLocal, shortcut: 'Space' },
  ],
  { target: trigger },
)
useKeyboardShortcuts(
  [
    { run: () => focusOption('next'), shortcut: 'ArrowDown' },
    { run: () => focusOption('previous'), shortcut: 'ArrowUp' },
    { run: () => focusOption('first'), shortcut: 'Home' },
    { run: () => focusOption('last'), shortcut: 'End' },
    { preventDefault: false, run: keepSpaceLocal, shortcut: 'Space' },
  ],
  { target: menu },
)
useKeyboardShortcuts([{ run: closeAndFocus, shortcut: 'Escape' }], {
  enabled: () => open.value && isTop.value,
  target: () => document,
})
useEventListener(window, 'click', onGlobalClick, { capture: true })
</script>

<template>
  <div
    v-if="options.length"
    ref="root"
    class="relative shrink-0"
    @focusout="onFocusOut"
  >
    <button
      ref="trigger"
      type="button"
      class="flex h-7 items-center gap-1.5 rounded-sm border border-edge px-2 text-xs text-ink-dim hover:bg-edge hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      :aria-label="triggerLabel"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="toggleMenu"
    >
      <icon :name="selected?.icon ?? 'palette'" class="h-4 w-4" />
      <span>{{ selected?.label ?? themeLabel }}</span>
      <icon name="chevron-down" class="h-3 w-3" />
    </button>
    <div
      v-if="open"
      ref="menu"
      role="menu"
      :aria-label="themeLabel"
      :style="{ zIndex }"
      class="absolute right-0 top-full mt-1 min-w-32 rounded-(--studio-menu-radius) border border-edge bg-menu-surface py-1 [box-shadow:var(--td-shadow-2)]"
    >
      <button
        v-for="option in options"
        :key="option.commandId"
        type="button"
        role="menuitemradio"
        tabindex="-1"
        :data-command="option.commandId"
        :aria-checked="option.checked ?? false"
        :class="{ 'bg-menu-selected text-menu-selected-ink': option.checked }"
        :disabled="option.disabled"
        class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-ink enabled:hover:bg-menu-hover enabled:hover:text-menu-foreground focus-visible:bg-menu-hover focus-visible:text-menu-foreground disabled:cursor-not-allowed disabled:text-ink-disabled"
        @click="selectOption(option)"
      >
        <icon :name="option.icon ?? 'palette'" class="h-4 w-4" />
        <span class="flex-1">{{ option.label }}</span>
        <icon v-if="option.checked" name="check" class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
</template>
