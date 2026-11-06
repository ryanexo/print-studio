<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { ElementNode, InspectorSection } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { provideInspectorLayout } from '@/designer/context/inspector-layout'
import { useElementDefinition } from '@/designer/context/use-element-definition'
import { trans } from '@/locales/runtime'

import DialogTabs from '../../ui/dialog-tabs.vue'
import FormBlock from '../../ui/form-block.vue'
import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'
/**
 * 元素弹窗设置：与右侧属性面板共用同一套 Schema 字段组件，
 * 面向喜欢在独立窗口集中调整单个元素属性 / 样式的场景。
 * 编辑直接写回选中节点（与侧栏一致），每项改动提交一条历史记录。
 * 区块声明 tab 时 tab 提升为顶层归类，名称 / 变换收入基础页（数据驱动，无元素类型分支）。
 */
import DesignerForm from '../forms/designer-form.vue'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import { transformFieldsFor } from '../panels/transform-fields'

/** 基础 tab 的内部取值：区别于区块 tab 标题，避免同名冲突 */
const BASIC_TAB_VALUE = '__basic__'

const store = useEditorContext().store()

// 弹窗为宽容器：复合属性控件（如表格）据此切换宽版布局
provideInspectorLayout('wide')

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

const definition = useElementDefinition(function () {
  return node.value?.type
})

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(function () {
  return transformFieldsFor(definition.value)
})

const sections = computed<InspectorSection[]>(function () {
  return definition.value?.inspectorSections ?? []
})

/** 声明了 tab 的区块按首次出现顺序聚合为 tab 页 */
const tabGroups = computed(function () {
  const groups: { name: string; sections: InspectorSection[] }[] = []
  for (const section of sections.value) {
    const tab = section.tab
    if (!tab) {
      continue
    }
    const group = groups.find(function (candidate) {
      return candidate.name === tab
    })
    if (group) {
      group.sections.push(section)
    } else {
      groups.push({ name: tab, sections: [section] })
    }
  }
  return groups
})

/** 未声明 tab 的区块维持平铺渲染 */
const flatSections = computed<InspectorSection[]>(function () {
  return sections.value.filter(function (section) {
    return !section.tab
  })
})

/** 声明 tab 后内容按页归类，放大弹窗避免拥挤；无 tab 时维持紧凑尺寸 */
const dialogSize = computed(function () {
  if (tabGroups.value.length === 0) {
    return { height: 560, width: 460 }
  }
  return { height: 640, width: 720 }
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
    :width="dialogSize.width"
    :height="dialogSize.height"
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
    <div v-if="node" class="flex min-h-0 flex-1 flex-col">
      <!-- 无 tab 声明：名称 / 变换 / 区块平铺，维持紧凑布局 -->
      <template v-if="tabGroups.length === 0">
        <form-block
          class="shrink-0"
          :title="trans('designer.elementDialog.nameSection')"
        >
          <designer-form v-model="nameValues" :schema="nameSchema" />
        </form-block>

        <form-block
          class="shrink-0"
          :title="trans('designer.elementDialog.transformSection')"
        >
          <inspector-field-panel
            v-for="field in transformFields"
            :key="field.key"
            :field="field"
            :node="node"
            @commit="store.history.commit()"
          />
          <hint-text
            class="mt-1"
            :text="trans('designer.elementDialog.dimensionsHint')"
          />
        </form-block>

        <div
          v-if="flatSections.length > 0"
          class="min-h-0 flex-1 overflow-y-auto"
        >
          <form-block
            v-for="section in flatSections"
            :key="section.title"
            :title="section.title"
          >
            <inspector-field-panel
              v-for="field in section.fields"
              :key="field.key"
              :field="field"
              :node="node"
              @commit="store.history.commit()"
            />
          </form-block>
        </div>
      </template>

      <!-- 区块声明了 tab：tab 作为顶层归类，名称 / 变换 / 未归 tab 区块收入基础页 -->
      <dialog-tabs
        v-else
        class="min-h-0 flex-1"
        :default-value="BASIC_TAB_VALUE"
      >
        <t-tab-panel
          :value="BASIC_TAB_VALUE"
          :label="trans('designer.elementDialog.basicTab')"
        >
          <div class="h-full overflow-y-auto">
            <form-block :title="trans('designer.elementDialog.nameSection')">
              <designer-form v-model="nameValues" :schema="nameSchema" />
            </form-block>
            <form-block
              :title="trans('designer.elementDialog.transformSection')"
            >
              <inspector-field-panel
                v-for="field in transformFields"
                :key="field.key"
                :field="field"
                :node="node"
                @commit="store.history.commit()"
              />
              <hint-text
                class="mt-1"
                :text="trans('designer.elementDialog.dimensionsHint')"
              />
            </form-block>
            <form-block
              v-for="section in flatSections"
              :key="section.title"
              :title="section.title"
            >
              <inspector-field-panel
                v-for="field in section.fields"
                :key="field.key"
                :field="field"
                :node="node"
                @commit="store.history.commit()"
              />
            </form-block>
          </div>
        </t-tab-panel>
        <t-tab-panel
          v-for="group in tabGroups"
          :key="group.name"
          :value="group.name"
          :label="group.name"
        >
          <div class="h-full overflow-y-auto px-3 pb-3 pt-2">
            <template v-for="(section, sectionIndex) in group.sections" :key="section.title">
              <div v-if="group.sections.length > 1 && sectionIndex > 0" class="mb-3 mt-4 border-t border-edge pt-3 text-[12px] font-medium text-ink">
                {{ section.title }}
              </div>
              <inspector-field-panel
                v-for="field in section.fields"
                :key="field.key"
                :field="field"
                :node="node"
                @commit="store.history.commit()"
              />
            </template>
          </div>
        </t-tab-panel>
      </dialog-tabs>
    </div>
  </base-dialog>
</template>
