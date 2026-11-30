<script setup lang="ts">
import { ref } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'

const bem = useClassPrefix()
const props = defineProps<{
  disabled?: boolean
  mixed?: boolean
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
      :aria-label="
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      "
      @update:model-value="change"
      @change="$emit('commit')"
      @blur="$emit('blur', $event)"
    />
    <span v-if="!mixed" class="text-ink-dim">
      {{
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      }}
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
