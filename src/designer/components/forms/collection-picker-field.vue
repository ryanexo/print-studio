<script setup lang="ts">
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'

/**
 * s-form 扩展控件：循环区块的集合绑定入口。
 * 本身不直接产生值编辑（经数据绑定选择器回填），点击时向外发 open 事件，
 * 由宿主对话框拉起 BindingPicker 后写回字段值。
 * modelValue 经 defineModel 声明（满足 s-form 注册表的 model 契约检查）。
 */
defineEmits<{
  open: []
}>()

const model = defineModel<string>()
</script>

<template>
  <div class="flex flex-col gap-1">
    <button
      type="button"
      class="flex h-6 w-full min-w-0 items-center truncate rounded-sm border border-edge bg-panel-3 px-1.5 text-left text-[11px] text-ink outline-none focus:border-accent"
      :class="model ? '' : 'text-danger'"
      @click="$emit('open')"
    >
      <template v-if="model">
        <icon name="link" class="mr-1 inline h-3 w-3 shrink-0 text-accent" />
        {{ model }}
      </template>
      <template v-else>
        {{ trans('designer.collectionPickerField.unboundPlaceholder') }}
      </template>
    </button>
    <p class="text-[10px] leading-4 text-ink-dim/70">
      {{ trans('designer.collectionPickerField.relativeBindingHint') }}
    </p>
  </div>
</template>
