<script setup lang="ts">
import { ref } from 'vue'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { trans } from '@/locales/runtime'

const props = defineProps<{
  disabled?: boolean
  readonly?: boolean
}>()

const emit = defineEmits<{
  blur: [event: FocusEvent]
  commit: []
}>()

const model = defineModel<boolean>()
const controlRef = ref<HTMLElement>()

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

function toggle(event: KeyboardEvent): void {
  if (event.repeat) {
    return
  }
  model.value = !model.value
  emit('commit')
}
</script>

<template>
  <div ref="controlRef" class="field-boolean">
    <t-switch
      role="switch"
      :tabindex="disabled || readonly ? -1 : 0"
      :aria-checked="Boolean(model)"
      :model-value="model"
      :disabled="disabled || readonly"
      :aria-label="
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      "
      @update:model-value="change"
      @change="$emit('commit')"
      @blur="$emit('blur', $event)"
    />
    <span class="text-ink-dim">
      {{
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      }}
    </span>
  </div>
</template>

<style scoped>
.field-boolean {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: var(--td-comp-size-m);
}
.field-boolean:focus-within {
  outline: 1px solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--td-radius-default);
}
</style>
