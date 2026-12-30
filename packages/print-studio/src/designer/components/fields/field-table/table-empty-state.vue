<script setup lang="ts">
import Icon from '../../ui/icon.vue'

/** 网格整体或表体为空时，集中展示仍可执行的操作。 */
defineProps<{ compact?: boolean; hint?: string; title: string }>()
</script>

<template>
  <div
    data-component="table-empty-state"
    class="flex flex-col items-center justify-center gap-2 border-edge bg-panel-2 px-3 text-center text-xs"
    :class="
      compact
        ? 'min-h-24 border-t py-3'
        : 'min-h-44 rounded-[var(--td-radius-default)] border py-6'
    "
  >
    <icon v-if="!compact" name="table" class="size-7 text-ink-dim" />
    <span class="font-medium text-ink">{{ title }}</span>
    <span v-if="hint" class="text-ink-dim">{{ hint }}</span>
    <div v-if="$slots.default" class="flex flex-wrap justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
