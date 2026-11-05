<script setup lang="ts">
import { trans } from '@/locales/runtime'

defineEmits<{
  commit: []
}>()

const model = defineModel<boolean>()
</script>

<template>
  <label class="flex cursor-pointer items-center gap-2">
    <!-- 原生 checkbox 保持可访问性：点击 label 任意位置 / 聚焦后空格都能切换 -->
    <input
      v-model="model"
      type="checkbox"
      class="sr-only"
      @change="$emit('commit')"
    />
    <span
      class="relative inline-block h-4 w-7 rounded-full transition-colors"
      :class="model ? 'bg-accent' : 'bg-panel-3 border border-edge'"
    >
      <span
        class="absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all"
        :style="{ left: model ? '14px' : '2px' }"
      ></span>
    </span>
    <span class="text-ink-dim">
      {{
        model
          ? trans('designer.fieldBoolean.enabledLabel')
          : trans('designer.fieldBoolean.disabledLabel')
      }}
    </span>
  </label>
</template>
