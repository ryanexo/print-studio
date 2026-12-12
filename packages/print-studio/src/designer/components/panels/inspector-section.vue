<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode, InspectorSection } from '../../../core/types'

import { usesVariableText } from '../../../core/inspector'
import {
  groupAdjacentInspectorFields,
  isCompactIconChoice,
} from '../forms/inspector-field-layout'
import FormBlock from '../ui/form-block.vue'
import InspectorChoiceRow from './inspector-choice-row.vue'
import InspectorFieldPanel from './inspector-field.vue'
import { getPanelToggle, isCompactPanelField } from './inspector-panel-layout'

/** 属性面板的 Schema 卡片，按侧栏可用宽度组织长短控件。 */
const props = defineProps<{
  emphasize?: boolean
  node: ElementNode
  section: InspectorSection
}>()
const emit = defineEmits<{ commit: [] }>()

const cells = computed(() => {
  return groupAdjacentInspectorFields(props.section.fields, (field) => {
    if (hasIconToggle(field)) {
      return 'toggle'
    }
    if (isCompactIconChoice(field)) {
      return 'choice'
    }
    return undefined
  })
})

const hasCompactSelect = computed(() =>
  props.section.fields.some(
    (field) =>
      field.type === 'select' &&
      field.panelCompact &&
      isCompactPanelField(field),
  ),
)

const trailingActions = computed(() => {
  const trailingCell = cells.value.at(-1)
  return (
    props.section.panel?.columns === 3 &&
    Boolean(
      trailingCell &&
      trailingCell.length <= 2 &&
      hasIconToggle(trailingCell[0]),
    )
  )
})

function hasIconToggle(field: InspectorSection['fields'][number]): boolean {
  return Boolean(getPanelToggle(field)?.icon)
}

function usesCardHeading(field: InspectorSection['fields'][number]): boolean {
  return (
    props.section.fields.length === 1 &&
    usesVariableText(field) &&
    (props.section.panel?.primary?.includes(field.key) ?? false)
  )
}
</script>

<template>
  <form-block
    variant="inspector"
    :emphasize="emphasize"
    :title="section.title"
    :hint="section.hint?.(node)"
  >
    <div
      class="@container/fields grid grid-cols-2 gap-x-2 gap-y-1.5 @max-[190px]/inspector:grid-cols-1"
      :class="{
        '@max-[240px]/inspector:grid-cols-1': hasCompactSelect,
        '@min-[265px]/inspector:grid-cols-3':
          section.panel?.columns === 3 && !trailingActions,
        '@min-[218px]/inspector:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]':
          trailingActions,
      }"
    >
      <div
        v-for="cell in cells"
        :key="cell[0].key"
        class="min-w-0 self-end"
        :class="{
          'col-span-full': !isCompactPanelField(cell[0]),
          '@max-[224px]/fields:col-span-full': cell[0].type === 'color',
          'grid grid-flow-col auto-cols-(--td-comp-size-m) gap-1':
            hasIconToggle(cell[0]) && cell.length <= 2,
          'flex flex-wrap gap-1 [&>*]:w-(--td-comp-size-m)':
            hasIconToggle(cell[0]) && cell.length > 2,
        }"
      >
        <inspector-choice-row
          v-if="cell.length > 1 && isCompactIconChoice(cell[0])"
          :fields="cell"
          :node="node"
          panel
          @commit="emit('commit')"
        />
        <template v-else>
          <inspector-field-panel
            v-for="field in cell"
            :key="field.key"
            :field="field"
            :node="node"
            :card-heading="usesCardHeading(field) ? section.title : undefined"
            compact
            panel
            stacked
            @commit="emit('commit')"
          />
        </template>
      </div>
    </div>
  </form-block>
</template>
