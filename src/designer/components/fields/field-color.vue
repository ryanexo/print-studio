<script setup lang="ts">
import { computed } from 'vue'

import { trans } from '@/locales/runtime'

defineProps<{
  allowNone?: boolean
}>()

const emit = defineEmits<{
  commit: []
}>()

const model = defineModel<string>()

const isNone = computed(function () {
  const value = model.value?.trim().toLowerCase()
  return !value || value === 'transparent' || value === 'none'
})

const swatchValue = computed(function () {
  const value = model.value
  return typeof value === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(value)
    ? value
    : '#ffffff'
})

function setNone(): void {
  model.value = 'transparent'
  // 点「无颜色」是明确的编辑动作：与色板 / 文本输入一样提交历史
  emit('commit')
}
</script>

<template>
  <div class="flex items-center gap-1">
    <input
      type="color"
      class="h-6 w-7 shrink-0 rounded-sm"
      :value="swatchValue"
      :title="isNone ? trans('designer.fieldColor.noColorLabel') : model"
      @input="model = ($event.target as HTMLInputElement).value"
      @change="$emit('commit')"
    />
    <input
      type="text"
      :value="model ?? ''"
      class="w-full min-w-0 rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
      @input="model = ($event.target as HTMLInputElement).value"
      @change="$emit('commit')"
    />
    <button
      v-if="allowNone"
      type="button"
      class="h-6 w-6 shrink-0 rounded-sm border border-edge bg-panel-3 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
      :title="trans('designer.fieldColor.transparentTitle')"
      @click="setNone"
    >
      {{ trans('designer.fieldColor.clearSymbol') }}
    </button>
  </div>
</template>
