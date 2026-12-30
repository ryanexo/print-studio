<script setup lang="ts">
/** 让输入区与尾部操作共享尺寸、边框及交互状态。 */
defineProps<{
  disabled?: boolean
  expanded?: boolean
  size?: 'large' | 'medium' | 'small'
  status?: 'default' | 'error' | 'success' | 'warning'
}>()
</script>

<template>
  <div
    data-component="split-input-frame"
    class="group/split w-full min-w-0 [--split-input-height:var(--td-comp-size-m)] data-[size=small]:[--split-input-height:var(--td-comp-size-s)] data-[size=large]:[--split-input-height:var(--td-comp-size-l)]"
    :class="
      $slots.append &&
      'flex h-(--split-input-height) items-stretch rounded-(--td-radius-small) border border-edge-2 bg-(--td-bg-color-specialcomponent) focus-within:border-focus-border data-expanded:border-focus-border has-[[aria-expanded=true]]:border-focus-border data-disabled:bg-panel-2'
    "
    :data-joined="$slots.append ? true : undefined"
    :data-size="size"
    :data-disabled="disabled || undefined"
    :data-expanded="expanded || undefined"
    :data-status="status"
  >
    <div data-part="split-input-frame__body" class="min-w-0 flex-1">
      <slot />
    </div>
    <div
      v-if="$slots.append"
      data-component="split-input-frame__append"
      class="flex w-[var(--split-input-append-width,calc(var(--split-input-height)-2px))] shrink-0 border-s border-edge-2 text-ink-dim group-data-disabled/split:text-ink-disabled"
    >
      <slot name="append" />
    </div>
  </div>
</template>

<style scoped>
/* 底层 TDesign 输入和共用边框之间只保留一层交互样式。 */
[data-joined] [data-part='split-input-frame__body'] :deep(.t-input) {
  min-height: 0;
  height: calc(var(--split-input-height) - 2px);
  border: 0;
  border-radius: 0;
  background: transparent !important;
  box-shadow: none !important;
}
[data-joined][data-status='success'] {
  border-color: var(--td-success-color);
}
[data-joined][data-status='warning'] {
  border-color: var(--td-warning-color);
}
[data-joined][data-status='error'] {
  border-color: var(--td-error-color);
}
[data-joined]:not([data-disabled])
  [data-component='split-input-frame__append']:where(:hover):not(
    :has(button:disabled)
  ) {
  background: var(--color-panel-3);
}
[data-expanded] [data-component='split-input-frame__append'],
[data-component='split-input-frame__append']:has(
  :focus-visible,
  [aria-expanded='true']
) {
  background: var(--color-accent-soft);
}
[data-component='split-input-frame__append'] :deep(button:focus-visible) {
  outline: none;
  box-shadow: none;
}
</style>
