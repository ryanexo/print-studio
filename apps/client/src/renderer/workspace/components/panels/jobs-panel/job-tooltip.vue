<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ content: string }>()
const focused = ref(false)
const hovered = ref(false)

/** 为悬停提示补充键盘焦点入口。 */
function handleFocus(event: FocusEvent): void {
  focused.value =
    event.target instanceof Element && event.target.matches(':focus-visible')
}

/** 不影响关闭菜单或抽屉等更外层的 Escape 操作。 */
function dismiss(): void {
  focused.value = false
  hovered.value = false
}
</script>

<template>
  <t-tooltip :content="content" :visible="focused || hovered" destroy-on-close>
    <span
      class="block min-w-0"
      @mouseenter="hovered = true"
      @mouseleave="hovered = false"
      @focusin="handleFocus"
      @focusout="focused = false"
      @keydown.esc="dismiss"
    >
      <slot />
    </span>
  </t-tooltip>
</template>
