<script setup lang="ts">
import { computed } from 'vue'

import type {
  TableBorders,
  TableColumn,
  TableColumnStyle,
  TableProps,
} from '../../../../elements/table/table-style'

import {
  resolveTableBodyStyle,
  resolveTableHeaderStyle,
} from '../../../../elements/table/table-cell-style'
import { trans } from '../../../../locales/runtime'
import SectionDisclosure from '../../ui/section-disclosure.vue'
import FieldTableBorders from '../field-table-borders.vue'
import FieldTableStyleEditor from './field-table-style-editor.vue'

const props = defineProps<{
  column: TableColumn
  insideCard?: boolean
  kind: 'body' | 'header'
  tableProps: TableProps
}>()
const model = defineModel<TableColumnStyle>()
const emit = defineEmits<{ commit: [] }>()
const isHeader = computed(() => props.kind === 'header')
const label = computed(() => {
  return trans(
    isHeader.value
      ? 'designer.fieldTable.headerStyleLabel'
      : 'designer.fieldTable.bodyStyleLabel',
  )
})
const inheritLabel = computed(() => {
  return trans(
    isHeader.value
      ? 'designer.fieldTable.inheritHeaderStyleLabel'
      : 'designer.fieldTable.inheritBodyStyleLabel',
  )
})
const style = computed(() => {
  if (isHeader.value) {
    return resolveTableHeaderStyle(props.tableProps, {
      ...props.column,
      headerStyle: model.value,
    })
  }
  return resolveTableBodyStyle(props.tableProps, {
    ...props.column,
    bodyStyle: model.value,
  })
})
const borders = computed(() => {
  if (isHeader.value) {
    return (
      model.value?.borders ??
      props.tableProps.headerBorders ??
      props.tableProps.borders
    )
  }
  return model.value?.borders ?? props.tableProps.borders
})

function setInherited(value: boolean): void {
  model.value = value ? undefined : snapshotStyle()
  emit('commit')
}

function snapshotStyle(): TableColumnStyle {
  const { background, ...textStyle } = style.value
  return { ...textStyle, background: background || undefined }
}

function update(patch: TableColumnStyle): void {
  model.value = { ...(model.value ?? snapshotStyle()), ...patch }
  emit('commit')
}

function updateBorders(value: unknown): void {
  update({ borders: value as TableBorders })
}
</script>

<template>
  <field-table-style-editor
    data-test-part="table-column-style"
    :appearance="style"
    :inside-card="insideCard"
    :inherit-label="inheritLabel"
    :inherited="!model"
    :label="label"
    @patch="update"
    @update:inherited="setInherited"
  >
    <section-disclosure
      data-part="table-column-style__borders"
      class="mt-3"
      :title="trans('elements.tableElement.bordersLabel')"
    >
      <field-table-borders
        :model-value="borders"
        @update:model-value="updateBorders"
      />
    </section-disclosure>
  </field-table-style-editor>
</template>
