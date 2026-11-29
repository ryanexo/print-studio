<script setup lang="ts">
withDefaults(defineProps<{ tone?: string }>(), { tone: '' })

const toneClasses: Record<string, string | undefined> = {
  accent: 'bg-accent-solid text-on-accent',
  canceled: 'bg-panel-2 text-ink-dim',
  cancelPending: 'bg-warning-surface text-warning',
  failed: 'bg-danger-surface text-danger',
  paused: 'bg-warning-surface text-warning',
  previewing: 'bg-accent-soft text-accent',
  rendering: 'bg-accent-soft text-accent',
  submitted: 'bg-success-surface text-success',
  submitting: 'bg-accent-soft text-accent',
  success: 'bg-success-surface text-success',
  unknown: 'bg-warning-surface text-warning',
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
