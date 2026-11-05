<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { ElementNode } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { elementRegistry } from '@/core/element-registry'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'
import SectionTitle from '../../ui/section-title.vue'
/**
 * 元素弹窗设置：与右侧属性面板共用同一套 Schema 字段组件，
 * 面向喜欢在独立窗口集中调整单个元素属性 / 样式的场景。
 * 编辑直接写回选中节点（与侧栏一致），每项改动提交一条历史记录。
 */
import DesignerForm from '../forms/designer-form.vue'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import { transformFieldsFor } from '../panels/transform-fields'

const store = useEditorContext().store()

const node = computed<ElementNode | null>(function () {
  if (store.ui.activeDialog.name !== 'element') {
    return null
  }
  return store.selection.primary
})

const nameValues = ref<SFormValues>({ name: '' })
const nameSchema = computed<SFormSchema>(function () {
  return [
    {
      field: 'name',
      label: trans('designer.elementDialog.nameLabel'),
      props: {
        onBlur: function () {
          if (node.value) {
            store.element.rename(
              node.value.id,
              String(nameValues.value.name ?? ''),
            )
          }
        },
        placeholder: trans('designer.elementDialog.namePlaceholder'),
      },
      type: 'input',
    },
  ]
})

const definition = computed(function () {
  return node.value ? elementRegistry.get(node.value.type) : undefined
})

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(function () {
  return transformFieldsFor(definition.value)
})

// 选中元素被删除 / 取消选择时自动关闭，避免悬空编辑
watch(
  function () {
    return node.value?.name
  },
  function (name) {
    nameValues.value = { name: name ?? '' }
  },
  { immediate: true },
)

watch(node, function (value) {
  if (!value && store.ui.activeDialog.name === 'element') {
    store.ui.closeDialog()
  }
})
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'element' && !!node"
    :title="node?.name ?? trans('designer.elementDialog.defaultTitle')"
    :width="460"
    :body-padding="false"
    :cancel-btn="null"
    :confirm-btn="trans('designer.elementDialog.closeButton')"
    @close="store.ui.closeDialog()"
    @confirm="store.ui.closeDialog()"
  >
    <template #header>
      <icon :name="definition?.icon ?? 'dots'" class="h-4 w-4 text-accent" />
      <span
        class="max-w-[220px] truncate text-[12px] text-ink"
        :title="node?.name"
      >
        {{ node?.name }}
      </span>
      <span class="text-[10px] text-ink-dim/70">
        {{ definition?.label ?? node?.type }}
      </span>
    </template>

    <!-- 内容区：与侧栏同一套 Schema 驱动字段，修改即时写回文档 -->
    <div v-if="node" class="min-h-0 flex-1 overflow-y-auto">
      <div class="px-3 pb-2 pt-2">
        <designer-form v-model="nameValues" :schema="nameSchema" />
      </div>

      <section-title
        :title="trans('designer.elementDialog.transformSection')"
      />
      <div class="px-3 pb-2 pt-1">
        <inspector-field-panel
          v-for="field in transformFields"
          :key="field.key"
          :field="field"
          :node="node"
          @commit="store.history.commit()"
        />
        <p class="mt-1 text-[10px] text-ink-dim/70">
          {{ trans('designer.elementDialog.dimensionsHint') }}
        </p>
      </div>

      <template
        v-for="section in definition?.inspectorSections ?? []"
        :key="section.title"
      >
        <section-title :title="section.title" />
        <div class="px-3 pb-2 pt-1">
          <inspector-field-panel
            v-for="field in section.fields"
            :key="field.key"
            :field="field"
            :node="node"
            @commit="store.history.commit()"
          />
        </div>
      </template>
    </div>
  </base-dialog>
</template>
