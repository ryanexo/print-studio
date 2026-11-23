<script setup lang="ts">
/**
 * ApiDoc：API 文档容器。
 * 展示 API 名称、简介与版本标记，内部组合 ApiSignature / ApiParams 等。
 */
const props = defineProps<{
  /** API 分类标签，如 function / property */
  kind?: string
  /** API 名称 */
  name: string
  /** 引入版本，如 0.2.0；不传不显示版本标签 */
  since?: string
}>()
</script>

<template>
  <section class="ps-api-doc">
    <header class="ps-api-doc__header">
      <h3 class="ps-api-doc__name">
        <code>{{ props.name }}</code>
        <span v-if="props.kind" class="ps-api-doc__tag ps-api-doc__tag--type">
          {{ props.kind }}
        </span>
        <span
          v-if="props.since"
          class="ps-api-doc__tag ps-api-doc__tag--version"
        >
          since v{{ props.since }}
        </span>
      </h3>
      <div class="ps-api-doc__intro">
        <slot />
      </div>
    </header>
    <slot name="body" />
  </section>
</template>

<style scoped>
.ps-api-doc {
  margin: 32px 0;
}

.ps-api-doc__header {
  padding: 14px 16px;
  background: var(--api-bg-soft);
  border: 1px solid var(--api-border);
  border-radius: 8px 8px 0 0;
}

.ps-api-doc__name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.6;
}

.ps-api-doc__name code {
  color: var(--api-text-1);
  font-size: 16px;
  font-weight: 600;
}

.ps-api-doc__intro {
  margin-top: 6px;
  color: var(--api-text-2);
  font-size: 13.5px;
}

.ps-api-doc__intro :deep(p) {
  margin: 0;
  line-height: 1.7;
}
</style>
