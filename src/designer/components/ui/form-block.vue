<script setup lang="ts">
/**
 * 统一表单区块：父级 sticky 标题条，嵌套子级使用轻量标题与分隔线。
 * 区块标题与内容内边距在此收口，调用方不再手工组合标题条与内边距 div；
 * 头部相对最近的滚动容器吸附；flush 供调用方自管内边距的场景（如整栏布局）。
 */
import HintText from './hint-text.vue'

withDefaults(
  defineProps<{
    /** 内容区免内边距，布局交由调用方 */
    flush?: boolean
    /** 标题下方的区块级说明文字 */
    hint?: string
    title: string
  }>(),
  { flush: false, hint: '' },
)
</script>

<template>
  <div class="form-block">
    <div class="form-block__header">
      <span class="form-block__title" :title="title">{{ title }}</span>
      <!-- 右侧操作区（可选）：标题行内嵌的小按钮等 -->
      <div v-if="$slots.actions" class="form-block__actions">
        <slot name="actions" />
      </div>
    </div>
    <div v-if="hint" class="form-block__hint px-3 pt-2">
      <hint-text class="whitespace-pre-line" :text="hint" />
    </div>
    <!-- flush：纵向整栏布局并铺满剩余空间，供内部自带滚动的面板使用 -->
    <div
      class="form-block__content"
      :class="flush ? 'flex min-h-0 flex-1 flex-col' : 'px-3 py-2'"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.form-block {
  --form-block-sticky-offset: 30px;

  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  min-width: 0;
}
.form-block__header {
  position: sticky;
  top: 0;
  z-index: var(--z-index-panel-heading);
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 4px 12px;
  border-top: 1px solid var(--color-edge-2);
  border-bottom: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  color: var(--color-ink);
  font-size: 12px;
  font-weight: 600;
}
.form-block__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.form-block__content {
  position: relative;
  z-index: 0;
}
.form-block__actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

/* 层级由嵌套结构决定，跨字段组件、插槽与面板统一生效。 */
.form-block :deep(.form-block) {
  --form-block-sticky-offset: 0px;
}
.form-block :deep(.form-block > .form-block__header) {
  position: static;
  z-index: auto;
  min-height: 26px;
  padding: 4px 0;
  border-top: 0;
  border-bottom: 1px solid var(--color-edge);
  background: transparent;
  color: var(--color-ink);
  font-size: 11px;
  font-weight: 500;
}
.form-block :deep(.form-block > .form-block__hint),
.form-block :deep(.form-block > .form-block__content) {
  padding-right: 0;
  padding-left: 0;
}
</style>
