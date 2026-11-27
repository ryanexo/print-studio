<script setup lang="ts">
/** 用 TDesign 轨道展示不含百分比的执行状态。 */
defineProps<{ label: string }>()
</script>

<template>
  <div
    class="relative overflow-hidden rounded-[2px] after:absolute after:inset-y-0 after:left-0 after:w-[35%] after:rounded-[inherit] after:bg-[var(--td-brand-color)] after:content-[''] motion-safe:after:animate-[job-progress_1.4s_ease-in-out_infinite_alternate]"
    role="progressbar"
    :aria-label="label"
  >
    <t-progress
      :percentage="0"
      :label="false"
      :stroke-width="4"
      aria-hidden="true"
    />
  </div>
</template>

<style>
@keyframes job-progress {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(285%);
  }
}
</style>
