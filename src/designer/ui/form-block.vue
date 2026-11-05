<script setup lang="ts">
/**
 * 统一表单区块：sticky 标题条 +（可选）区块说明 + 内容容器。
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
  <div class="form-block flex min-w-0 flex-col">
    <div
      class="sticky top-0 z-panel-heading flex items-center justify-between border-b border-edge bg-panel px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-dim"
    >
      <span>{{ title }}</span>
      <!-- 右侧操作区（可选）：标题行内嵌的小按钮等 -->
      <slot name="actions" />
    </div>
    <hint-text v-if="hint" class="px-3 pt-1.5" :text="hint" />
    <!-- flush：纵向整栏布局并铺满剩余空间，供内部自带滚动的面板使用 -->
    <div :class="flush ? 'flex min-h-0 flex-1 flex-col' : 'px-3 pb-2'">
      <slot />
    </div>
  </div>
</template>
