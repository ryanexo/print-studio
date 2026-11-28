<script setup lang="ts">
import { ref } from 'vue'

/** 工作台的紧凑文字操作；TDesign Link 不提供无地址操作的原生键盘语义。 */
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ click: [] }>()
const link = ref<{ $el: HTMLAnchorElement }>()

/** 执行已启用的文字操作。 */
function activate(): void {
  if (!props.disabled) {
    emit('click')
  }
}

/** 将焦点移回操作入口。 */
function focus(): void {
  link.value?.$el.focus()
}

defineExpose({ focus })
</script>

<template>
  <t-link
    ref="link"
    class="focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    :aria-disabled="disabled || undefined"
    :disabled="disabled"
    :tabindex="disabled ? -1 : 0"
    :underline="false"
    hover="color"
    role="button"
    theme="primary"
    @click="activate"
    @keydown.enter.prevent="activate"
    @keydown.space.prevent
    @keyup.space.prevent="activate"
  >
    <slot />
  </t-link>
</template>
