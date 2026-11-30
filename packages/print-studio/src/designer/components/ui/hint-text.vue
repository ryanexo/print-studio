<script setup lang="ts">
import { computed } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'

/** 统一提示样式，通过 variant 区分提示语义。 */
const bem = useClassPrefix()

const props = withDefaults(
  defineProps<{
    text?: string
    variant?: 'accent' | 'danger' | 'dim'
  }>(),
  { text: '', variant: 'dim' },
)

const VARIANT_THEMES = {
  accent: 'info',
  danger: 'error',
  dim: 'info',
} as const

const theme = computed(() => {
  return VARIANT_THEMES[props.variant]
})
</script>

<template>
  <div class="max-w-full">
    <t-alert
      data-component="hint-text"
      class="min-w-0 max-w-full text-start"
      :class="bem('hint-text')"
      :close-btn="false"
      :theme="theme"
    >
      <slot>{{ text }}</slot>
    </t-alert>
  </div>
</template>
