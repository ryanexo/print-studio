<script setup lang="ts">
import HintText from '../ui/hint-text.vue'

withDefaults(
  defineProps<{
    help?: string
    label?: string
    variant?: 'inset' | 'plain'
  }>(),
  { help: '', label: '', variant: 'plain' },
)
</script>

<template>
  <fieldset
    class="designer-field-group my-2 min-w-0 w-full border-0 border-t border-edge pt-2"
    :class="{ 'designer-field-group--inset': variant === 'inset' }"
  >
    <legend
      v-if="label"
      class="designer-field-group__title max-w-full pr-2 text-xs font-medium text-ink wrap-anywhere [line-height:20px]"
    >
      {{ label }}
    </legend>
    <div
      v-if="$slots.actions"
      class="designer-field-group__actions flex justify-end gap-2 mb-2"
    >
      <slot name="actions" />
    </div>
    <div class="designer-field-group__content min-w-0"><slot /></div>
    <hint-text v-if="help" :text="help" />
  </fieldset>
</template>

<style scoped>
.designer-field-group--inset {
  padding: 8px 12px 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
.designer-field-group--inset > .designer-field-group__title {
  padding: 0 6px;
}
</style>
