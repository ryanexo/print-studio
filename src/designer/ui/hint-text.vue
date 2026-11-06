<script setup lang="ts">
import { computed } from 'vue'

/**
 * 统一提示文案：收拢散落各处的裸 <p> 提示，保证字号 / 行高 / 色调一致。
 * variant 定色调、size 定字号，均为查表映射，不做条件分支。
 */
const props = withDefaults(
  defineProps<{
    size?: 'md' | 'sm'
    text?: string
    variant?: 'accent' | 'danger' | 'dim'
  }>(),
  { size: 'sm', text: '', variant: 'dim' },
)

const VARIANT_CLASSES = {
  accent: 'text-accent',
  danger: 'text-danger',
  dim: 'text-ink-dim',
} as const

const SIZE_CLASSES = {
  md: 'text-[11px] leading-[18px]',
  sm: 'text-[10px] leading-4',
} as const

const classes = computed(function () {
  return [SIZE_CLASSES[props.size], VARIANT_CLASSES[props.variant]]
})
</script>

<template>
  <p class="hint-text [overflow-wrap:anywhere]" :class="classes">
    <slot>{{ text }}</slot>
  </p>
</template>
