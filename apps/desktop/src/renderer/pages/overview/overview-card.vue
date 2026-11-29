<script setup lang="ts">
/** 统一工作台卡片的标题和操作区；整块内容或脚注操作可去除内边距。 */
defineProps<{
  flushBody?: boolean
  flushFooter?: boolean
  title: string
  titleId: string
}>()
</script>

<template>
  <t-card
    class="overview-card min-w-0"
    :class="{
      'overview-card--flush-body': flushBody,
      'overview-card--flush-footer': flushFooter,
    }"
    role="region"
    :aria-labelledby="titleId"
    bordered
  >
    <template #title>
      <h2 :id="titleId" class="m-0 text-sm font-semibold">{{ title }}</h2>
    </template>
    <template v-if="$slots.actions" #actions>
      <div class="flex flex-wrap justify-end gap-x-3 gap-y-1">
        <slot name="actions" />
      </div>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </t-card>
</template>

<style scoped>
.overview-card {
  display: flex;
  flex-direction: column;
  overflow: clip;
  container: overview-card / inline-size;
}

.overview-card :deep(.t-loading__parent) {
  flex: 1;
}

.overview-card :deep(.t-card__header) {
  min-block-size: 2.75rem;
  padding: var(--spacing-client-inset-y-m) var(--spacing-client-inset-x-l);
  border-block-end: 1px solid var(--color-edge);
}

/* TDesign 的头脚包装器默认不可收缩，长地址等内容会顶出卡片边界。 */
.overview-card :deep(.t-card__header-wrapper, .t-card__footer-wrapper) {
  min-inline-size: 0;
}

.overview-card :deep(.t-card__body) {
  padding: 0.75rem var(--spacing-client-inset-x-l);
}

.overview-card :deep(.t-card__footer) {
  min-block-size: 2.75rem;
  margin-block-start: auto;
  padding: var(--spacing-client-inset-y-m) var(--spacing-client-inset-x-l);
  background: var(--color-panel-2);
  border-block-start: 1px solid var(--color-edge);
}

.overview-card--flush-body :deep(.t-card__body) {
  padding: 0;
}

.overview-card--flush-footer :deep(.t-card__footer) {
  padding: 0;
}
</style>
