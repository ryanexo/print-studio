<script setup lang="ts">
import { computed, ref } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'

const bem = useClassPrefix()
const props = defineProps<{
  disabled?: boolean
  /** 标签由外层表单显示时仅保留开关的无障碍名称。 */
  hideLabel?: boolean
  label?: string
  mixed?: boolean
  readonly?: boolean
}>()

const emit = defineEmits<{
  blur: [event: FocusEvent]
  commit: []
}>()

const model = defineModel<boolean>()
const controlRef = ref<HTMLElement>()
const displayLabel = computed(() => {
  if (props.label !== undefined) {
    return props.label
  }
  return model.value
    ? trans('designer.fieldBoolean.enabledLabel')
    : trans('designer.fieldBoolean.disabledLabel')
})

useKeyboardShortcuts([{ run: toggle, shortcut: ['Space', 'Enter'] }], {
  enabled: function () {
    return !props.disabled && !props.readonly
  },
  isolate: true,
  target: controlRef,
})

function change(value: boolean | number | string): void {
  model.value = Boolean(value)
}

function changeMixed(): void {
  change(true)
  emit('commit')
}

function toggle(event: KeyboardEvent): void {
  if (event.repeat) {
    return
  }
  model.value = !model.value
  emit('commit')
}
</script>

<template>
  <div
    ref="controlRef"
    data-component="field-boolean"
    class="inline-flex min-h-[var(--td-comp-size-m)] items-center gap-2"
    :class="bem('field-boolean')"
  >
    <t-checkbox
      v-if="mixed"
      indeterminate
      :checked="false"
      :disabled="disabled || readonly"
      aria-checked="mixed"
      @change="changeMixed"
    />
    <t-switch
      v-else
      role="switch"
      :tabindex="disabled || readonly ? -1 : 0"
      :aria-checked="Boolean(model)"
      :model-value="model"
      :disabled="disabled || readonly"
      :aria-label="displayLabel"
      @update:model-value="change"
      @change="$emit('commit')"
      @blur="$emit('blur', $event)"
    />
    <span v-if="!mixed && !hideLabel" class="text-ink-dim">
      {{ displayLabel }}
    </span>
  </div>
</template>

<style scoped>
[data-component='field-boolean']:focus-within {
  outline: 1px solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--td-radius-default);
}
</style>
