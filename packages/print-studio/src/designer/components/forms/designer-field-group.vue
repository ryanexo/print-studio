<script setup lang="ts">
import { useClassPrefix } from '../../../composables/use-class-prefix'
import HintText from '../ui/hint-text.vue'

const bem = useClassPrefix()

withDefaults(
  defineProps<{
    help?: string
    label?: string
    variant?: 'bare' | 'inset' | 'plain'
  }>(),
  { help: '', label: '', variant: 'plain' },
)
</script>

<template>
  <fieldset
    data-component="designer-field-group"
    :data-variant="variant"
    class="my-2 min-w-0 w-full border-0 border-t border-edge pt-2"
    :class="[
      bem('designer-field-group'),
      { [bem('designer-field-group--inset')]: variant === 'inset' },
    ]"
  >
    <legend
      v-if="label"
      data-component="designer-field-group__title"
      class="max-w-full pr-2 text-xs font-medium text-ink wrap-anywhere [line-height:20px]"
      :class="[
        bem('designer-field-group__title'),
        { 'sr-only': variant === 'bare' },
      ]"
    >
      {{ label }}
    </legend>
    <div
      v-if="$slots.actions"
      class="flex justify-end gap-2 mb-2"
      :class="bem('designer-field-group__actions')"
    >
      <slot name="actions" />
    </div>
    <div class="min-w-0" :class="bem('designer-field-group__content')">
      <slot />
    </div>
    <hint-text v-if="help" :text="help" />
  </fieldset>
</template>

<style scoped>
[data-component='designer-field-group'][data-variant='bare'] {
  margin: 0;
  padding: 0;
  border: 0;
}

[data-component='designer-field-group'][data-variant='inset'] {
  padding: 8px 12px 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
[data-component='designer-field-group'][data-variant='inset']
  > [data-component='designer-field-group__title'] {
  padding: 0 6px;
}
</style>
