<script setup lang="ts">
/** 统一工作台卡片的标题、主操作与轻量辅助脚注；flush 供撑满内容的列表使用。 */
defineProps<{ flush?: boolean; title: string; titleId: string }>()
</script>

<template>
  <t-card
    class="overview-card min-w-0"
    :class="{ 'overview-card--flush': flush }"
    role="region"
    :aria-labelledby="titleId"
    bordered
  >
    <template #title>
      <h2 :id="titleId" class="m-0 text-sm font-semibold">{{ title }}</h2>
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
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
  container: overview-card / inline-size;
}

.overview-card :deep(.t-loading__parent) {
  flex: 1;
}

.overview-card :deep(.t-card__header) {
  min-block-size: 2.75rem;
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l);
  border-block-end: 1px solid var(--td-border-level-1-color);
}

/* TDesign 的头脚包装器默认不可收缩，长地址等内容会顶出卡片边界。 */
.overview-card :deep(.t-card__header-wrapper, .t-card__footer-wrapper) {
  min-inline-size: 0;
}

.overview-card :deep(.t-card__body) {
  padding: 0.75rem var(--td-comp-paddingLR-l);
}

.overview-card--flush :deep(.t-card__body) {
  padding: 0;
}

.overview-card :deep(.t-card__footer) {
  min-block-size: 2.75rem;
  margin-block-start: auto;
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l);
  background: var(--td-bg-color-secondarycontainer);
  border-block-start: 1px solid var(--td-border-level-1-color);
}
</style>
