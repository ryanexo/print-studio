<script setup lang="ts">
withDefaults(defineProps<{ tone?: string }>(), { tone: '' })

const toneClasses: Record<string, string | undefined> = {
  canceled: 'bg-panel-2 text-ink-dim',
  cancelPending: 'bg-client-warning-bg text-warning',
  failed: 'bg-client-danger-bg text-danger',
  paused: 'bg-client-warning-bg text-warning',
  previewing: 'bg-accent-soft text-accent',
  rendering: 'bg-accent-soft text-accent',
  submitted: 'bg-client-success-bg text-success',
  submitting: 'bg-accent-soft text-accent',
  success: 'bg-client-success-bg text-success',
  unknown: 'bg-client-warning-bg text-warning',
}
</script>

<template>
  <span
    class="flex-none rounded-client-control px-2 py-0.75 text-xs"
    :class="toneClasses[tone] ?? 'bg-panel-2 text-ink-dim'"
  >
    <slot />
  </span>
</template>
