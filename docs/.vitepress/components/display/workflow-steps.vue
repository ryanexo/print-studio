<script setup lang="ts">
import { StepItem as TStepItem, Steps as TSteps } from 'tdesign-vue-next'
import { computed } from 'vue'

/**
 * 完整工作流的分步导航条（基于 TDesign t-steps）：紧凑横排步骤，支持链接跳转。
 */
export interface WorkflowStep {
  /** 页面内锚点或文档链接；空则不可点击 */
  link?: string
  title: string
}

const props = defineProps<{
  /** 当前步骤序号（1 起始），仅标亮 */
  current?: number
  steps: WorkflowStep[]
}>()

const currentIndex = computed(() =>
  props.current && props.current > 0 ? props.current - 1 : -1,
)
</script>

<template>
  <div class="ps-wf-steps">
    <TSteps :current="currentIndex" theme="default" readonly>
      <TStepItem
        v-for="step in props.steps"
        :key="step.title"
        :title="step.title"
      >
        <template #title>
          <a v-if="step.link" class="ps-wf-steps__link" :href="step.link">
            {{ step.title }}
          </a>
          <span v-else class="ps-wf-steps__text">{{ step.title }}</span>
        </template>
      </TStepItem>
    </TSteps>
  </div>
</template>

<style scoped>
.ps-wf-steps {
  margin: 16px 0;
  padding: 10px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  overflow-x: auto;
}

.ps-wf-steps :deep(.t-steps) {
  --td-font-size-body-large: 12.5px;
  --td-font-size-body-medium: 12px;
  --td-line-height-body-large: 20px;
  flex-wrap: nowrap;
  align-items: center;
}

.ps-wf-steps :deep(.t-steps-item) {
  flex: 1 0 auto;
  min-width: fit-content;
}

.ps-wf-steps :deep(.t-steps-item__inner) {
  display: flex;
  align-items: center;
}

.ps-wf-steps :deep(.t-steps-item__icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-right: 6px;
}

.ps-wf-steps :deep(.t-steps-item__icon--number) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  line-height: 1;
}

.ps-wf-steps :deep(.t-steps-item__title) {
  font-size: 12.5px;
  white-space: nowrap;
  padding-right: 10px;
}

.ps-wf-steps :deep(.t-steps-item__title::after) {
  top: 50%;
  transform: translateY(-50%);
}

.ps-wf-steps__link,
.ps-wf-steps__text {
  color: inherit;
  font-weight: 500;
  text-decoration: none;
}

.ps-wf-steps__link:hover {
  color: var(--vp-c-brand-1);
}
</style>
