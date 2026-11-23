<script setup lang="ts">
/**
 * 完整工作流的分步导航条：横排步骤，支持链接跳转。
 */
export interface WorkflowStep {
  title: string
  /** 页面内锚点或文档链接；空则不可点击 */
  link?: string
}

const props = defineProps<{
  steps: WorkflowStep[]
  /** 当前步骤序号（1 起始），仅标亮 */
  current?: number
}>()
</script>

<template>
  <ol class="ps-wf-steps">
    <li
      v-for="(step, index) in props.steps"
      :key="step.title"
      class="ps-wf-steps__item"
      :class="{
        'ps-wf-steps__item--current': props.current === index + 1,
      }"
    >
      <span class="ps-wf-steps__dot">{{ index + 1 }}</span>
      <a v-if="step.link" class="ps-wf-steps__link" :href="step.link">
        {{ step.title }}
      </a>
      <span v-else class="ps-wf-steps__text">{{ step.title }}</span>
      <span
        v-if="index < props.steps.length - 1"
        class="ps-wf-steps__arrow"
        aria-hidden="true"
      >
        →
      </span>
    </li>
  </ol>
</template>

<style scoped>
.ps-wf-steps {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 0;
  margin: 16px 0;
  padding: 12px 16px;
  list-style: none;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  font-size: 13px;
}

.ps-wf-steps__item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ps-wf-steps__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 11px;
  font-weight: 600;
  flex: none;
}

.ps-wf-steps__item--current .ps-wf-steps__dot {
  background: var(--vp-c-brand-1);
  color: #fff;
}

.ps-wf-steps__link,
.ps-wf-steps__text {
  color: var(--vp-c-text-1);
  font-weight: 500;
  text-decoration: none;
}

.ps-wf-steps__link:hover {
  color: var(--vp-c-brand-1);
}

.ps-wf-steps__arrow {
  margin: 0 8px;
  color: var(--vp-c-text-3);
}
</style>
