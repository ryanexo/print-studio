<script setup lang="ts">
import { computed } from 'vue'

/** 统一提示容器与文字样式，通过 variant 区分提示语义。 */
const props = withDefaults(
  defineProps<{
    text?: string
    variant?: 'accent' | 'danger' | 'dim'
  }>(),
  { text: '', variant: 'dim' },
)

const VARIANT_CLASSES = {
  accent: 'border-accent/20 bg-accent/5 text-accent',
  danger: 'border-danger/20 bg-danger/5 text-danger',
  dim: 'border-accent/20 bg-accent/5 text-ink-dim',
} as const

const classes = computed(() => {
  return VARIANT_CLASSES[props.variant]
})
</script>

<template>
  <p
    class="hint-text m-0 min-w-0 max-w-full rounded-sm border px-2 py-1.5 text-start text-compact leading-normal [overflow-wrap:anywhere]"
    :class="classes"
  >
    <slot>{{ text }}</slot>
  </p>
</template>
