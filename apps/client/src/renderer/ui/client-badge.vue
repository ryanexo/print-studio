<script setup lang="ts">
withDefaults(defineProps<{ tone?: string }>(), { tone: '' })

const toneClasses: Record<string, string | undefined> = {
  canceled: 'bg-client-warning-bg text-warning',
  failed: 'bg-client-danger-bg text-danger',
  rendering: 'bg-accent-soft text-accent',
  submitted: 'bg-client-success-bg text-success',
  submitting: 'bg-accent-soft text-accent',
  success: 'bg-client-success-bg text-success',
  unknown: 'bg-client-warning-bg text-warning',
}
</script>

<template>
  <span
    class="flex-none rounded-client-control px-2 py-0.75 text-[11px]"
    :class="toneClasses[tone] ?? 'bg-panel-2 text-ink-dim'"
  >
    <slot />
  </span>
</template>
