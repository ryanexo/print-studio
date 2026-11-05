<script setup lang="ts">
defineProps<{
  title: string
}>()
</script>

<template>
  <div
    class="sticky top-0 z-panel-heading flex items-center justify-between border-b border-edge bg-panel px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-dim"
  >
    <span>{{ title }}</span>
    <!-- 右侧操作区（可选）：标题行内嵌的小按钮等 -->
    <slot />
  </div>
</template>
