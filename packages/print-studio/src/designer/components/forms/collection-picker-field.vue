<script setup lang="ts">
import { trans } from '../../../locales/runtime'
import Icon from '../ui/icon.vue'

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
    <t-button
      variant="outline"
      block
      type="button"
      class="min-w-0 justify-start"
      :theme="model ? 'default' : 'danger'"
      :title="
        model || trans('designer.collectionPickerField.unboundPlaceholder')
      "
      @click="$emit('open')"
    >
      <span v-if="model" class="flex min-w-0 items-center gap-1">
        <icon name="link" class="shrink-0 text-sm text-accent" />
        <span data-part="collection-path" class="min-w-0 truncate">
          {{ model }}
        </span>
      </span>
      <template v-else>
        {{ trans('designer.collectionPickerField.unboundPlaceholder') }}
      </template>
    </t-button>
  </div>
</template>
