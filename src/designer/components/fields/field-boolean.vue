<script setup lang="ts">
import { Switch } from 'tdesign-vue-next'

import { trans } from '@/locales/runtime'

defineProps<{
  disabled?: boolean
  readonly?: boolean
}>()

defineEmits<{
  blur: [event: FocusEvent]
  commit: []
}>()

const model = defineModel<boolean>()
</script>

<template>
  <label class="field-boolean">
    <input
      v-model="model"
      type="checkbox"
      class="sr-only"
      :disabled="disabled || readonly"
      @change="$emit('commit')"
      @blur="$emit('blur', $event)"
    />
    <Switch
      :model-value="model"
      :disabled="disabled || readonly"
      class="pointer-events-none"
      aria-hidden="true"
    />
    <span class="text-ink-dim">
      {{
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      }}
    </span>
  </label>
</template>

<style scoped>
.field-boolean {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: var(--td-comp-size-m);
  cursor: pointer;
}
.field-boolean:focus-within {
  outline: 1px solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--td-radius-default);
}
</style>
