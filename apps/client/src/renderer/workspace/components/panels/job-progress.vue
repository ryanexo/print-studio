<script setup lang="ts">
/** 用 TDesign 轨道展示不含百分比的执行状态。 */
defineProps<{ label: string }>()
</script>

<template>
  <div class="job-progress" role="progressbar" :aria-label="label">
    <t-progress
      :percentage="0"
      :label="false"
      :stroke-width="4"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.job-progress {
  position: relative;
  overflow: hidden;
  border-radius: 2px;
}
.job-progress::after {
  position: absolute;
  inset: 0 auto 0 0;
  width: 35%;
  border-radius: inherit;
  background: var(--td-brand-color);
  content: '';
  animation: job-progress 1.4s ease-in-out infinite alternate;
}
@keyframes job-progress {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(285%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .job-progress::after {
    animation: none;
  }
}
</style>
