<script setup lang="ts">
import { ButtonGroup } from '@printstack/print-studio/ui'
import { computed, useId } from 'vue'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    label: string
    primary?: boolean
    text?: boolean
  }>(),
  { disabled: false, primary: false, text: false },
)
const emit = defineEmits<{ click: [] }>()
const id = useId()
const actions = computed(() => {
  let variant: 'base' | 'outline' | 'text' = 'outline'
  if (props.text) {
    variant = 'text'
  } else if (props.primary) {
    variant = 'base'
  }
  return [
    {
      disabled: props.disabled,
      id,
      text: props.label,
      theme: props.primary ? ('primary' as const) : ('default' as const),
      variant,
    },
  ]
})
</script>

<template>
  <button-group :actions="actions" size="medium" @click="emit('click')" />
</template>
