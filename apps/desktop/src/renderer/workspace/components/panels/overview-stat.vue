<script setup lang="ts">
import ClientEmptyValue from '@/renderer/ui/client-empty-value.vue'

/** 首页指标数值块：标签、大号数值与可选口径说明，数值变化时淡入更新。 */
defineProps<{ hint?: string; label: string; value?: string }>()
</script>

<template>
  <div class="overview-stat">
    <p class="overview-stat__label m-0">{{ label }}</p>
    <Transition name="overview-stat-flip" mode="out-in">
      <p v-if="value" :key="value" class="overview-stat__value m-0">
        {{ value }}
      </p>
      <ClientEmptyValue
        v-else
        key="overview-stat-empty"
        class="overview-stat__value client-empty-value"
      />
    </Transition>
    <p v-if="hint" class="overview-stat__hint m-0">{{ hint }}</p>
  </div>
</template>

<style scoped>
.overview-stat {
  display: grid;
  align-content: start;
  gap: var(--td-size-3);
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l);
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--td-radius-large);
}

.overview-stat__label {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
}

.overview-stat__value {
  color: var(--td-text-color-primary);
  font: var(--td-font-title-large);
  font-variant-numeric: tabular-nums;
}

/* 无数据的指标不放大占位文本，避免抢走真实数值的视觉焦点。 */
.overview-stat__value.client-empty-value {
  font: var(--td-font-body-large);
  align-self: center;
}

.overview-stat__hint {
  color: var(--td-text-color-placeholder);
  font-size: var(--td-font-size-body-small);
}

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
