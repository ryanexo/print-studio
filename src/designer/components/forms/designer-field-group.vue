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
    class="designer-field-group"
    :class="{ 'designer-field-group--inset': variant === 'inset' }"
  >
    <legend v-if="label" class="designer-field-group__title">
      {{ label }}
    </legend>
    <div v-if="$slots.actions" class="designer-field-group__actions">
      <slot name="actions" />
    </div>
    <div class="designer-field-group__content"><slot /></div>
    <hint-text v-if="help" :text="help" />
  </fieldset>
</template>

<style scoped>
.designer-field-group {
  min-width: 0;
  width: 100%;
  margin: 8px 0;
  padding: 8px 0 0;
  border: 0;
  border-top: 1px solid var(--color-edge);
}
.designer-field-group__title {
  max-width: 100%;
  padding: 0 8px 0 0;
  color: var(--color-ink);
  font-size: 12px;
  font-weight: 500;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.designer-field-group__content {
  min-width: 0;
}
.designer-field-group__actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-bottom: 8px;
}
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
