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
import InspectorButton from './inspector-button.vue'
import InspectorFieldPanel from './inspector-field.vue'
import { transformFieldsFor } from './transform-fields'

const { commands, elements } = useEditorContext()
const store = useEditorContext().store()

const activePage = computed(() => store.page.active)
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
        <div class="flex flex-col gap-2 px-2.5 pt-2.5">
          <designer-form v-model="nameValues" :schema="nameSchema" />
          <dl
            class="grid grid-cols-[minmax(0,1fr)_auto] rounded-md border border-edge bg-panel-2"
          >
            <div class="min-w-0 px-2.5 py-2">
              <dt
                class="flex items-center gap-1 text-caption leading-4 text-ink-dim"
              >
                <icon name="file" class="size-3 shrink-0" aria-hidden="true" />
                {{ trans('designer.controlPanel.currentPageLabel') }}
              </dt>
              <dd class="mt-0.5 min-w-0">
                <strong
                  class="block truncate text-xs leading-4"
                  :title="activePage.name"
                >
                  {{ activePage.name }}
                </strong>
                <span
                  class="block text-caption leading-4 text-ink-dim tabular-nums"
                >
                  {{
                    trans('designer.controlPanel.pageDimensions', {
                      width: round(activePage.width),
                      height: round(activePage.height),
                    })
                  }}
                </span>
              </dd>
            </div>
            <div class="min-w-16 border-l border-edge px-2.5 py-2 text-right">
              <dt class="text-caption leading-4 text-ink-dim">
                {{ trans('designer.controlPanel.pagesLabel') }}
              </dt>
              <dd class="mt-0.5 text-xs font-semibold leading-4 tabular-nums">
                {{
                  trans('designer.controlPanel.pageCount', {
                    count: store.page.list.length,
                  })
                }}
              </dd>
            </div>
          </dl>
          <div
            v-if="!store.panel.documentHintDismissed"
            class="relative flex items-start gap-2 rounded-md border border-accent/40 bg-accent-subtle p-2.5 pr-9 text-compact leading-relaxed text-ink"
            role="note"
          >
            <icon name="info" class="mt-0.5 size-4 shrink-0 text-accent" />
            <div class="min-w-0 space-y-0.5">
              <p>{{ trans('designer.controlPanel.drawElementHint') }}</p>
              <p>{{ trans('designer.controlPanel.panAndZoomHint') }}</p>
              <p>{{ trans('designer.controlPanel.guidesHint') }}</p>
            </div>
            <inspector-button
              class="absolute top-1 right-1"
              icon="close"
              :label="trans('designer.controlPanel.dismissHintTitle')"
              @click="store.panel.dismissDocumentHint"
            />
          </div>
        </div>
      </template>

      <!-- 多选 -->
      <template v-else-if="store.selection.nodes.length > 1">
        <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
        <template v-if="store.repeatGroup.selected">
          <form-block
            :title="trans('designer.controlPanel.repeatGroupSection')"
          >
            <div
              class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-compact leading-5 text-accent/90"
            >
              <p class="truncate font-medium">
                {{ store.repeatGroup.selected.name }}
              </p>
              <p class="truncate font-mono text-caption opacity-80">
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
              class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-compact leading-5 text-accent/90"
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
              <p class="truncate font-mono text-caption opacity-80">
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
