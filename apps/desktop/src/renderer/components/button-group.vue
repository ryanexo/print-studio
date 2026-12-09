<script setup lang="ts">
import type { ButtonProps } from 'tdesign-vue-next'

import { computed } from 'vue'

import type { ButtonAction } from './button-action'

/** 使用桌面端的 TDesign 控件渲染一组相关操作。 */
const props = withDefaults(
  defineProps<{
    actions: readonly ButtonAction[]
    disabled?: boolean
    size?: ButtonProps['size']
    wrap?: boolean
  }>(),
  { size: undefined, wrap: true },
)
const emit = defineEmits<{
  click: [action: { e: MouseEvent; id: ButtonAction['id'] }]
}>()
const visibleActions = computed(() =>
  props.actions.filter((action) => action.visible !== false),
)

/** 先执行单项操作，再把点击结果交给按钮组调用方。 */
async function click(action: ButtonAction, event: MouseEvent): Promise<void> {
  await action.onClick?.(event)
  emit('click', { e: event, id: action.id })
}
</script>

<template>
  <div
    class="flex gap-client-gutter-s"
    :class="wrap ? 'flex-wrap' : 'flex-nowrap'"
    role="group"
  >
    <t-button
      v-for="action in visibleActions"
      :key="action.id"
      :data-action-id="action.id"
      :disabled="disabled || action.disabled"
      :href="action.href"
      :icon="action.icon"
      :loading="action.loading"
      :size="action.size ?? size"
      :tag="action.tag"
      :theme="action.theme"
      :variant="action.variant"
      @click="click(action, $event)"
    >
      {{ action.text }}
    </t-button>
  </div>
</template>
