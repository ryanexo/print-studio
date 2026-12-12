<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import { getContextInspectorSections } from '../../../core/inspector'
import { resolvePageExtensionNode } from '../../../core/page-extensions'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useElementDefinition } from '../../context/use-element-definition'
import AlignGrid from '../ui/align-grid.vue'
import AlignTarget from '../ui/align-target.vue'
import FormBlock from '../ui/form-block.vue'
import HintText from '../ui/hint-text.vue'
import IconButton from '../ui/icon-button.vue'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'
import { planInspectorPanel } from './inspector-panel-layout'
import InspectorSection from './inspector-section.vue'
import InspectorTransform from './inspector-transform.vue'

const ctx = useEditorContext()
const { commands, elements } = ctx
const store = ctx.store()
const selectedGroup = computed(() =>
  store.selection.units.length === 1 ? store.selection.groups[0] : undefined,
)
const selectedGroupBounds = computed(() =>
  selectedGroup.value ? store.selection.bounds : null,
)

const firstSelected = computed<ElementNode | null>(() => {
  const selected = store.selection.primary

  return selected
    ? resolvePageExtensionNode(store.document.data, selected, elements)
    : null
})

const definition = useElementDefinition(() => {
  return firstSelected.value?.type
})

const layout = computed(() => {
  const node = firstSelected.value
  if (!node) {
    return { primary: [], secondary: [] }
  }
  return planInspectorPanel(
    getContextInspectorSections(
      definition.value?.inspectorSections ?? [],
      store.document.data,
      node,
      elements,
    ),
    node,
  )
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
</script>

<template>
  <panel-frame
    panel-id="control"
    :title="trans('designer.controlPanel.panelTitle')"
  >
    <div
      v-if="!selectedGroup && !firstSelected"
      data-part="inspector-empty"
      class="grid flex-1 content-center justify-items-center gap-2 px-4 py-3 text-center"
    >
      <icon name="select" class="text-4xl text-accent" />
      <strong class="text-xs text-ink">
        {{ trans('designer.controlPanel.emptySelection') }}
      </strong>
      <p class="text-xs text-ink-dim">
        {{ trans('designer.controlPanel.emptySelectionHint') }}
      </p>
    </div>
    <section
      v-else
      class="@container/inspector flex w-full shrink-0 flex-col gap-1 bg-panel-2 px-2 py-1.5"
    >
      <template v-if="selectedGroup">
        <form-block
          variant="inspector"
          :title="trans(`designer.layerGroupKinds.${selectedGroup.kind}`)"
        >
          <template #actions>
            <icon-button
              v-if="selectedGroup.kind !== 'elementGroup'"
              icon="sliders"
              :label="
                trans(
                  selectedGroup.kind === 'repeatGroup'
                    ? 'designer.controlPanel.groupSettingsLabel'
                    : 'designer.followBlock.groupSettingsTitle',
                )
              "
              @click="
                commands.dispatch(
                  selectedGroup.kind === 'repeatGroup'
                    ? 'data.editRepeatGroup'
                    : 'data.editFollow',
                  selectedGroup.sourceId,
                )
              "
            />
          </template>
          <p class="truncate font-medium">{{ selectedGroup.name }}</p>
          <hint-text>
            {{
              trans('designer.controlPanel.selectionSummary', {
                count: selectedGroup.elementIds.length,
              })
            }}
          </hint-text>
          <dl
            v-if="selectedGroupBounds"
            class="flex flex-wrap gap-x-3 text-xs tabular-nums"
          >
            <div>
              <dt class="inline">
                {{ trans('designer.controlPanel.groupPositionX') }}
              </dt>
              <dd class="inline">{{ round(selectedGroupBounds.x) }}</dd>
            </div>
            <div>
              <dt class="inline">
                {{ trans('designer.controlPanel.groupPositionY') }}
              </dt>
              <dd class="inline">{{ round(selectedGroupBounds.y) }}</dd>
            </div>
            <div>
              <dt class="inline">
                {{ trans('designer.controlPanel.groupWidth') }}
              </dt>
              <dd class="inline">{{ round(selectedGroupBounds.width) }}</dd>
            </div>
            <div>
              <dt class="inline">
                {{ trans('designer.controlPanel.groupHeight') }}
              </dt>
              <dd class="inline">{{ round(selectedGroupBounds.height) }}</dd>
            </div>
          </dl>
        </form-block>
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.alignObjectsSection')"
        >
          <align-grid target="page" />
        </form-block>
      </template>
      <!-- 多选 -->
      <template v-else-if="store.selection.units.length > 1">
        <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
        <template
          v-if="!store.selection.groups.length && store.repeatGroup.selected"
        >
          <form-block
            variant="inspector"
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
          variant="inspector"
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
                count: store.selection.units.length,
              })
            }}
          </hint-text>
        </form-block>
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.alignObjectsSection')"
        >
          <align-grid />
        </form-block>
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.distributeObjectsSection')"
        >
          <align-grid kind="distribute" />
        </form-block>
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.distributeSpacingSection')"
        >
          <align-grid kind="spacing" />
        </form-block>
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.alignToSection')"
        >
          <align-target />
        </form-block>
      </template>

      <template v-else-if="firstSelected">
        <div
          class="flex min-w-0 items-center gap-2 py-0.5"
          data-part="inspector-selection"
        >
          <span
            class="grid size-7 shrink-0 place-items-center rounded-sm bg-accent-soft text-brand-ink"
          >
            <icon :name="definition?.icon ?? 'dots'" />
          </span>
          <div class="min-w-0 flex-1">
            <p
              class="truncate text-xs font-semibold text-ink"
              :title="firstSelected.name"
            >
              {{ firstSelected.name }}
            </p>
            <p v-if="definition" class="truncate text-caption text-ink-dim">
              {{ definition.label }}
            </p>
          </div>
          <icon-button
            icon="sliders"
            :label="trans('designer.controlPanel.elementSettingsButton')"
            @click="commands.dispatch('element.openSettings')"
          />
          <icon-button
            icon="close"
            :label="trans('designer.controlPanel.clearSelection')"
            @click="commands.dispatch('selection.clear')"
          />
        </div>
        <inspector-section
          v-for="(section, index) in layout.primary"
          :key="`${firstSelected.id}:primary:${section.sourceIndex}`"
          :section="section"
          :node="firstSelected"
          :emphasize="index === 0"
          @commit="store.history.commit()"
        />
        <form-block
          variant="inspector"
          :title="trans('designer.controlPanel.transformSection')"
        >
          <inspector-transform
            :definition="definition"
            :node="firstSelected"
            @commit="store.history.commit()"
          />
        </form-block>

        <!-- 选中集构成区块，或单元素属于某区块：显示所属区块入口 -->
        <template v-if="inspectorGroup">
          <form-block
            variant="inspector"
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
          variant="inspector"
          :title="trans('designer.controlPanel.pageAlignSection')"
        >
          <align-grid />
        </form-block>
        <inspector-section
          v-for="section in layout.secondary"
          :key="`${firstSelected.id}:secondary:${section.sourceIndex}`"
          :section="section"
          :node="firstSelected"
          @commit="store.history.commit()"
        />
      </template>
    </section>
  </panel-frame>
</template>
