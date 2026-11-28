<script setup lang="ts">
import ClientEmptyValue from '@/renderer/components/client-empty-value.vue'

/** 首页指标数值块：标签、大号数值与可选口径说明，数值变化时淡入更新。 */
defineProps<{ hint?: string; label: string; value?: string }>()
</script>

<template>
  <div
    class="grid content-start gap-1.5 rounded-client-panel border border-edge bg-panel px-4 py-2"
  >
    <p class="m-0 text-ink-dim text-client-body-sm">{{ label }}</p>
    <Transition name="overview-stat-flip" mode="out-in">
      <p
        v-if="value"
        :key="value"
        class="m-0 text-ink text-client-title-lg font-semibold tabular-nums"
      >
        {{ value }}
      </p>
      <ClientEmptyValue
        v-else
        key="overview-stat-empty"
        class="self-center text-client-body-lg!"
      />
    </Transition>
    <p v-if="hint" class="m-0 text-client-ink-placeholder text-client-body-sm">
      {{ hint }}
    </p>
  </div>
</template>

<style scoped>
.overview-stat-flip-enter-active,
.overview-stat-flip-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.overview-stat-flip-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.overview-stat-flip-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .overview-stat-flip-enter-active,
  .overview-stat-flip-leave-active {
    transition: none;
  }
}
</style>
