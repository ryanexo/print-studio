<script setup lang="ts">
import type { InputProps, InputValue } from 'tdesign-vue-next'

import { useAttrs, useSlots } from 'vue'

import { vControlAttributes } from './control-attributes'
import SplitInputFrame from './split-input-frame.vue'

type InputEnterArgs = Parameters<NonNullable<InputProps['onEnter']>>

defineOptions({ inheritAttrs: false })

/** 复用 TDesign 文本输入的事件和内容插槽，可追加同框操作。 */
defineProps<{
  ariaLabel?: string
  disabled?: boolean
  size?: 'large' | 'medium' | 'small'
  status?: 'default' | 'error' | 'success' | 'warning'
}>()
const attrs = useAttrs()
const slots = useSlots()
const model = defineModel<string>()
const emit = defineEmits<{
  enter: InputEnterArgs
}>()

function inputAttrs(): Record<string, unknown> {
  const { 'aria-label': _ariaLabel, class: _class, ...forwarded } = attrs
  return forwarded
}

function inputSlotNames(): string[] {
  return Object.keys(slots).filter((name) => name !== 'append')
}

function update(value: InputValue): void {
  model.value = String(value)
}

function onEnter(...args: InputEnterArgs): void {
  emit('enter', ...args)
}
</script>

<template>
  <split-input-frame
    :class="$attrs.class"
    :disabled="disabled"
    :status="status"
    :size="size"
  >
    <t-input
      v-control-attributes="{
        'aria-label': ariaLabel ?? ($attrs['aria-label'] as string | undefined),
      }"
      v-bind="inputAttrs()"
      :disabled="disabled"
      :model-value="model"
      :size="size"
      :status="status"
      @update:model-value="update"
      @enter="onEnter"
    >
      <template v-for="name in inputSlotNames()" #[name]="slotProps">
        <slot :name="name" v-bind="slotProps ?? {}" />
      </template>
    </t-input>
    <template v-if="$slots.append" #append>
      <slot name="append" />
    </template>
  </split-input-frame>
</template>
