<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { ElementNode } from '@/core/types'

import {
  getContextInspectorSections,
  getPanelInspectorSections,
} from '@/core/inspector'
import { resolvePageExtensionNode } from '@/core/page-extensions'
import { useEditorContext } from '@/designer/context/editor-context'
import { useElementDefinition } from '@/designer/context/use-element-definition'
import { trans } from '@/locales/runtime'

import DesignerForm from '../forms/designer-form.vue'
import AlignGrid from '../ui/align-grid.vue'
import AlignTarget from '../ui/align-target.vue'
import FormBlock from '../ui/form-block.vue'
import HintText from '../ui/hint-text.vue'
import IconButton from '../ui/icon-button.vue'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'
import InspectorFieldPanel from './inspector-field.vue'
import { transformFieldsFor } from './transform-fields'

const { commands, elements } = useEditorContext()
const store = useEditorContext().store()

const nameValues = ref<SFormValues>({ name: '' })
const nameSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'name',
      label: trans('designer.controlPanel.nameLabel'),
      props: {
        onBlur: function () {
          commands.invoke(
            'document.rename',
            String(nameValues.value.name ?? ''),
          )
        },
      },
      type: 'input',
    },
  ]
})

const firstSelected = computed<ElementNode | null>(() => {
  const selected = store.selection.primary

  return selected
    ? resolvePageExtensionNode(store.document.data, selected, elements)
    : null
})

const definition = useElementDefinition(() => {
  return firstSelected.value?.type
})

const sections = computed(() => {
  if (!firstSelected.value) {
    return []
  }
  return getPanelInspectorSections(
    getContextInspectorSections(
      definition.value?.inspectorSections ?? [],
      store.document.data,
      firstSelected.value,
      elements,
    ),
    firstSelected.value,
  )
})

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(() => {
  return transformFieldsFor(definition.value)
})

/** 单选时的所属区块：选中集恰好构成区块，或该元素是某区块的成员 */
const inspectorGroup = computed(() => {
  if (store.repeatGroup.selected) {
    return store.repeatGroup.selected
  }
  return firstSelected.value
    ? (store.repeatGroup.findByElement(firstSelected.value.id) ?? null)
    : null
})

function round(value: number): number {
  return Math.round(value * 100) / 100
}

watch(
  () => {
    return store.document.data.name
  },
  (name) => {
    nameValues.value = { name }
  },
  { immediate: true },
)
</script>

<template>
  <panel-frame
    panel-id="control"
    :title="trans('designer.controlPanel.panelTitle')"
  >
    <aside class="flex w-full shrink-0 flex-col bg-panel pb-2">
      <!-- 未选中：文档信息 -->
      <template v-if="!firstSelected">
        <form-block :title="trans('designer.controlPanel.documentSection')">
          <designer-form v-model="nameValues" :schema="nameSchema" />
          <div class="flex items-center gap-2 py-0.5 text-[11px]">
            <label class="w-[68px] shrink-0 text-right text-ink-dim">
              {{ trans('designer.controlPanel.pagesLabel') }}
            </label>
            <span>
              {{
                trans('designer.controlPanel.pageCount', {
                  count: store.document.data.pages.length,
                })
              }}
            </span>
          </div>
          <div class="flex items-center gap-2 py-0.5 text-[11px]">
            <label class="w-[68px] shrink-0 text-right text-ink-dim">
              {{ trans('designer.controlPanel.currentPageLabel') }}
            </label>
            <span>
              {{
                trans('designer.controlPanel.pageSummary', {
                  height: round(store.page.active?.height ?? 0),
                  pageName: store.page.active?.name ?? '',
                  width: round(store.page.active?.width ?? 0),
                })
              }}
            </span>
          </div>
        </form-block>
        <form-block :title="trans('designer.controlPanel.hintsSection')">
          <hint-text>
            <span class="block">
              {{ trans('designer.controlPanel.drawElementHint') }}
            </span>
            <span class="mt-1 block">
              {{ trans('designer.controlPanel.panAndZoomHint') }}
            </span>
            <span class="mt-1 block">
              {{ trans('designer.controlPanel.guidesHint') }}
            </span>
            <span class="mt-1 block">
              {{ trans('designer.controlPanel.elementPropertiesHint') }}
            </span>
          </hint-text>
        </form-block>
      </template>

      <!-- 多选 -->
      <template v-else-if="store.selection.nodes.length > 1">
        <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
        <template v-if="store.repeatGroup.selected">
          <form-block
            :title="trans('designer.controlPanel.repeatGroupSection')"
          >
            <div
              class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-[11px] leading-5 text-accent/90"
            >
              <p class="truncate font-medium">
                {{ store.repeatGroup.selected.name }}
              </p>
              <p class="truncate font-mono text-[10px] opacity-80">
                {{
                  trans('designer.controlPanel.groupSummary', {
                    collection:
                      store.repeatGroup.selected?.collection ||
                      trans('designer.controlPanel.unboundCollection'),
                    count: store.repeatGroup.selected?.elementIds.length ?? 0,
                  })
                }}
              </p>
            </div>
            <div class="flex gap-1 pb-1">
              <icon-button
                icon="loop"
                :label="trans('designer.controlPanel.groupSettingsLabel')"
                @click="
                  commands.dispatch(
                    'data.editRepeatGroup',
                    store.repeatGroup.selected?.id,
                  )
                "
              />
              <icon-button
                icon="close"
                :label="trans('designer.controlPanel.ungroupLabel')"
                @click="
                  commands.dispatch(
                    'data.removeRepeatGroup',
                    store.repeatGroup.selected?.id ?? '',
                  )
                "
              />
            </div>
          </form-block>
        </template>
        <form-block
          :title="trans('designer.controlPanel.multiSelectionSection')"
        >
          <template #actions>
            <t-button
              variant="text"
              type="button"
              size="small"
              theme="primary"
              :disabled="!store.selection.sameType"
              :title="trans('designer.controlPanel.elementSettingsTitle')"
              @click="commands.dispatch('element.openSettings')"
            >
              <template #icon>
                <icon name="sliders" />
              </template>
              {{ trans('designer.controlPanel.elementSettingsButton') }}
            </t-button>
          </template>
          <hint-text>
            {{
              trans('designer.controlPanel.selectionSummary', {
                count: store.selection.nodes.length,
              })
            }}
          </hint-text>
        </form-block>
        <form-block :title="trans('designer.controlPanel.alignObjectsSection')">
          <align-grid />
        </form-block>
        <form-block
          :title="trans('designer.controlPanel.distributeObjectsSection')"
        >
          <align-grid kind="distribute" />
        </form-block>
        <form-block
          :title="trans('designer.controlPanel.distributeSpacingSection')"
        >
          <align-grid kind="spacing" />
        </form-block>
        <form-block :title="trans('designer.controlPanel.alignToSection')">
          <align-target />
        </form-block>
      </template>

      <!-- 单选：变换 + 类型专属属性（Schema 驱动） -->
      <template v-else>
        <form-block :title="trans('designer.controlPanel.transformSection')">
          <template #actions>
            <t-button
              variant="text"
              type="button"
              size="small"
              theme="primary"
              :title="trans('designer.controlPanel.elementSettingsTitle')"
              @click="commands.dispatch('element.openSettings')"
            >
              <template #icon>
                <icon name="sliders" />
              </template>
              {{ trans('designer.controlPanel.elementSettingsButton') }}
            </t-button>
          </template>
          <div class="flex flex-col">
            <inspector-field-panel
              v-for="field in transformFields"
              :key="field.key"
              :field="field"
              :node="firstSelected"
              @commit="store.history.commit()"
            />
          </div>
          <hint-text
            class="mt-1"
            :text="trans('designer.controlPanel.dimensionsHint')"
          />
        </form-block>

        <form-block :title="trans('designer.controlPanel.pageAlignSection')">
          <align-grid />
        </form-block>

        <!-- 选中集构成区块，或单元素属于某区块：显示所属区块入口 -->
        <template v-if="inspectorGroup">
          <form-block
            :title="trans('designer.controlPanel.repeatGroupSection')"
          >
            <div
              class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-[11px] leading-5 text-accent/90"
            >
              <p class="truncate font-medium">
                {{ inspectorGroup.name }}
                <span
                  v-if="!store.repeatGroup.selected"
                  class="ml-1 font-normal opacity-70"
                >
                  {{ trans('designer.controlPanel.groupMemberHint') }}
                </span>
              </p>
              <p class="truncate font-mono text-[10px] opacity-80">
                {{
                  trans('designer.controlPanel.groupBinding', {
                    collection:
                      inspectorGroup.collection ||
                      trans('designer.controlPanel.unboundCollection'),
                  })
                }}
              </p>
            </div>
            <div class="flex gap-1">
              <icon-button
                icon="loop"
                :label="trans('designer.controlPanel.groupSettingsLabel')"
                @click="
                  commands.dispatch('data.editRepeatGroup', inspectorGroup.id)
                "
              />
              <icon-button
                icon="close"
                :label="trans('designer.controlPanel.ungroupLabel')"
                @click="
                  commands.dispatch('data.removeRepeatGroup', inspectorGroup.id)
                "
              />
            </div>
          </form-block>
        </template>

        <form-block
          v-for="section in sections"
          :key="section.title"
          :title="section.title"
          :hint="section.hint?.(firstSelected)"
        >
          <inspector-field-panel
            v-for="field in section.fields"
            :key="field.key"
            :field="field"
            :node="firstSelected"
            @commit="store.history.commit()"
          />
        </form-block>
      </template>
    </aside>
  </panel-frame>
</template>
