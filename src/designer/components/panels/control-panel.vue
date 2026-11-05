<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { ElementNode } from '@/core/types'

import { useEditorContext } from '@/designer/context/editor-context'
import { useElementDefinition } from '@/designer/context/use-element-definition'
import { trans } from '@/locales/runtime'

import AlignGrid from '../../ui/align-grid.vue'
import IconButton from '../../ui/icon-button.vue'
import Icon from '../../ui/icon.vue'
import SectionTitle from '../../ui/section-title.vue'
import DesignerForm from '../forms/designer-form.vue'
import InspectorFieldPanel from './inspector-field.vue'
import { transformFieldsFor } from './transform-fields'

const { commands } = useEditorContext()
const store = useEditorContext().store()

const nameValues = ref<SFormValues>({ name: '' })
const nameSchema = computed<SFormSchema>(function () {
  return [
    {
      field: 'name',
      label: trans('designer.controlPanel.nameLabel'),
      props: {
        onBlur: function () {
          store.document.rename(String(nameValues.value.name ?? ''))
        },
      },
      type: 'input',
    },
  ]
})

const firstSelected = computed<ElementNode | null>(function () {
  return store.selection.primary
})

const definition = useElementDefinition(function () {
  return firstSelected.value?.type
})

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(function () {
  return transformFieldsFor(definition.value)
})

/** 单选时的所属区块：选中集恰好构成区块，或该元素是某区块的成员 */
const inspectorGroup = computed(function () {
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
  function () {
    return store.document.data.name
  },
  function (name) {
    nameValues.value = { name }
  },
  { immediate: true },
)
</script>

<template>
  <aside
    class="flex w-full shrink-0 flex-col overflow-y-auto border-l border-edge bg-panel"
  >
    <!-- 未选中：文档信息 -->
    <template v-if="!firstSelected">
      <section-title :title="trans('designer.controlPanel.documentSection')" />
      <div class="px-3 pb-3">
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
      </div>
      <section-title :title="trans('designer.controlPanel.hintsSection')" />
      <div class="px-3 pb-4 text-[11px] leading-5 text-ink-dim">
        <p>{{ trans('designer.controlPanel.drawElementHint') }}</p>
        <p>{{ trans('designer.controlPanel.panAndZoomHint') }}</p>
        <p>{{ trans('designer.controlPanel.guidesHint') }}</p>
        <p>{{ trans('designer.controlPanel.elementPropertiesHint') }}</p>
      </div>
    </template>

    <!-- 多选 -->
    <template v-else-if="store.selection.nodes.length > 1">
      <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
      <template v-if="store.repeatGroup.selected">
        <section-title
          :title="trans('designer.controlPanel.repeatGroupSection')"
        />
        <div class="px-3 pb-2">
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
                commands.execute(
                  'data.editRepeatGroup',
                  store.repeatGroup.selected?.id,
                )
              "
            />
            <icon-button
              icon="close"
              :label="trans('designer.controlPanel.ungroupLabel')"
              @click="
                commands.execute(
                  'data.removeRepeatGroup',
                  store.repeatGroup.selected?.id ?? '',
                )
              "
            />
          </div>
        </div>
      </template>
      <section-title
        :title="trans('designer.controlPanel.multiSelectionSection')"
      />
      <div class="px-3 pb-2 text-[11px] text-ink-dim">
        {{
          trans('designer.controlPanel.selectionSummary', {
            count: store.selection.nodes.length,
          })
        }}
      </div>
      <section-title
        :title="trans('designer.controlPanel.selectionAlignSection')"
      />
      <align-grid />
      <section-title
        :title="trans('designer.controlPanel.distributeSection')"
      />
      <div class="flex gap-1 px-3 pb-3">
        <icon-button
          icon="dist-h"
          :label="trans('designer.controlPanel.distributeHorizontallyLabel')"
          @click="commands.execute('element.distribute.h')"
        />
        <icon-button
          icon="dist-v"
          :label="trans('designer.controlPanel.distributeVerticallyLabel')"
          @click="commands.execute('element.distribute.v')"
        />
      </div>
    </template>

    <!-- 单选：变换 + 类型专属属性（Schema 驱动） -->
    <template v-else>
      <section-title :title="trans('designer.controlPanel.transformSection')">
        <t-button
          variant="text"
          type="button"
          class="flex items-center gap-1 rounded-sm px-1 py-0.5 text-[10px] normal-case tracking-normal text-accent hover:bg-panel-3"
          :title="trans('designer.controlPanel.elementSettingsTitle')"
          @click="commands.execute('element.openSettings')"
        >
          <icon name="sliders" class="h-3 w-3" />
          {{ trans('designer.controlPanel.elementSettingsButton') }}
        </t-button>
      </section-title>
      <div class="px-3 pb-2">
        <div class="flex flex-col">
          <inspector-field-panel
            v-for="field in transformFields"
            :key="field.key"
            :field="field"
            :node="firstSelected"
            @commit="store.history.commit()"
          />
        </div>
        <p class="mt-1 text-[10px] text-ink-dim/70">
          {{ trans('designer.controlPanel.dimensionsHint') }}
        </p>
      </div>

      <section-title :title="trans('designer.controlPanel.pageAlignSection')" />
      <align-grid class="pb-1" />

      <!-- 选中集构成区块，或单元素属于某区块：显示所属区块入口 -->
      <template v-if="inspectorGroup">
        <section-title
          :title="trans('designer.controlPanel.repeatGroupSection')"
        />
        <div class="px-3 pb-2">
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
                commands.execute('data.editRepeatGroup', inspectorGroup.id)
              "
            />
            <icon-button
              icon="close"
              :label="trans('designer.controlPanel.ungroupLabel')"
              @click="
                commands.execute('data.removeRepeatGroup', inspectorGroup.id)
              "
            />
          </div>
        </div>
      </template>

      <template
        v-for="section in definition?.inspectorSections ?? []"
        :key="section.title"
      >
        <section-title :title="section.title" />
        <div class="px-3 pb-2">
          <inspector-field-panel
            v-for="field in section.fields"
            :key="field.key"
            :field="field"
            :node="firstSelected"
            @commit="store.history.commit()"
          />
        </div>
      </template>
    </template>
  </aside>
</template>
