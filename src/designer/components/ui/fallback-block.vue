<script setup lang="ts">
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'

defineProps({
  /** 错误摘要（describeError 的结果） */
  detail: { default: '', type: String },
  /** 恢复动作文案：面板级用「重试」（重挂载子树），根级用「重新载入」 */
  retryText: { default: undefined, type: String },
  /** 降级标题 */
  title: { required: true, type: String },
})

const emit = defineEmits(['retry'])
</script>

<template>
  <div
    class="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 p-6 text-center"
  >
    <div class="text-[26px] leading-none text-danger/80">
      {{ trans('designer.fallbackBlock.warningSymbol') }}
    </div>
    <div class="text-[13px] font-medium text-ink">{{ title }}</div>
    <div
      v-if="detail"
      class="max-h-24 max-w-[420px] overflow-auto text-[12px] leading-5 text-ink-dim/80"
    >
      {{ detail }}
    </div>
    <t-button
      variant="text"
      class="mt-1 rounded border border-edge px-3 py-1 text-[12px] text-ink transition-colors hover:border-accent/70 hover:text-accent"
      type="button"
      @click="emit('retry')"
    >
      <template #icon><icon name="loop" class="h-3.5 w-3.5" /></template>
      {{ retryText ?? trans('designer.fallbackBlock.retryButton') }}
    </t-button>
  </div>
</template>
