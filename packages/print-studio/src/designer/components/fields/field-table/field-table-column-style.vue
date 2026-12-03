<script setup lang="ts">
import { computed } from 'vue'

import type {
  TableBorders,
  TableCellOverride,
  TableColumn,
  TableColumnStyle,
  TableProps,
} from '../../../../elements/table/table-style'

import { usePopupLayer } from '../../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { FONT_FAMILIES } from '../../../../core/render/text-layout'
import {
  resolveTableBodyStyle,
  resolveTableHeaderStyle,
} from '../../../../elements/table/table-cell-style'
import { trans } from '../../../../locales/runtime'
import DesignerFieldGroup from '../../forms/designer-field-group.vue'
import DesignerField from '../../forms/designer-field.vue'
import ValidatedNumberField from '../../forms/validated-number-field.vue'
import FieldBoolean from '../field-boolean.vue'
import FieldColor from '../field-color.vue'
import FieldInheritanceMode from '../field-inheritance-mode.vue'
import FieldTableBorders from '../field-table-borders.vue'

const bem = useClassPrefix()
const props = defineProps<{
  column: TableColumn
  kind: 'body' | 'header'
  tableProps: TableProps
}>()
const model = defineModel<TableColumnStyle>()
const emit = defineEmits<{ commit: [] }>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const isHeader = computed(() => props.kind === 'header')
const inherited = computed(() => {
  return !model.value
})
const style = computed(() => {
  if (isHeader.value) {
    return resolveTableHeaderStyle(props.tableProps, {
      ...props.column,
      headerStyle: model.value ?? undefined,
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
const alignOptions = computed(() => {
  return ['left', 'center', 'right'].map((value) => {
    return { label: trans(`designer.fieldTable.${value}AlignOption`), value }
  })
})
const vAlignOptions = computed(() => {
  return ['top', 'middle', 'bottom'].map((value) => {
    return { label: trans(`designer.fieldTable.${value}AlignOption`), value }
  })
})

function setInherited(value: boolean): void {
  if (value) {
    model.value = undefined
  } else {
    model.value = snapshotStyle()
  }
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
  <designer-field-group
    data-test-part="table-column-style"
    :class="bem('table-column-style')"
    :label="
      trans(
        isHeader
          ? 'designer.fieldTable.headerStyleLabel'
          : 'designer.fieldTable.bodyStyleLabel',
      )
    "
    variant="inset"
  >
    <field-inheritance-mode
      :model-value="inherited"
      :inherit-label="
        trans(
          isHeader
            ? 'designer.fieldTable.inheritHeaderStyleLabel'
            : 'designer.fieldTable.inheritBodyStyleLabel',
        )
      "
      @update:model-value="setInherited"
    />
    <div
      v-if="!inherited"
      data-test-part="table-column-style__grid"
      class="mt-3 flex flex-col gap-2"
      :class="bem('table-column-style__grid')"
    >
      <designer-field :label="trans('designer.fieldTable.backgroundTitle')">
        <field-color
          :model-value="style.background"
          allow-none
          @update:model-value="update({ background: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.textColorLabel')">
        <field-color
          :model-value="style.color"
          @update:model-value="update({ color: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.fontFamilyLabel')">
        <t-select
          :model-value="style.fontFamily"
          :options="FONT_FAMILIES"
          :popup-props="popupProps"
          @popup-visible-change="onVisibleChange"
          @update:model-value="update({ fontFamily: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.fontSizeLabel')">
        <validated-number-field
          :model-value="style.fontSize"
          :min="4"
          :max="60"
          :step="0.5"
          :suffix="trans('elements.tableElement.fontSizeUnit')"
          @update:model-value="update({ fontSize: Number($event) })"
        />
      </designer-field>
      <designer-field :label="trans('designer.fieldTable.alignTitle')">
        <t-select
          :model-value="style.align"
          :options="alignOptions"
          :popup-props="popupProps"
          @popup-visible-change="onVisibleChange"
          @update:model-value="
            update({ align: String($event) as TableCellOverride['align'] })
          "
        />
      </designer-field>
      <designer-field :label="trans('designer.fieldTable.vAlignTitle')">
        <t-select
          :model-value="style.vAlign"
          :options="vAlignOptions"
          :popup-props="popupProps"
          @popup-visible-change="onVisibleChange"
          @update:model-value="
            update({ vAlign: String($event) as TableCellOverride['vAlign'] })
          "
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.cellPaddingLabel')">
        <validated-number-field
          :model-value="style.paddingMm"
          :min="0"
          :max="10"
          :step="0.5"
          :suffix="trans('elements.tableElement.distanceUnit')"
          @update:model-value="update({ paddingMm: Number($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.headerBoldLabel')">
        <field-boolean
          :model-value="style.bold"
          @update:model-value="update({ bold: Boolean($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.headerWrapLabel')">
        <field-boolean
          :model-value="style.wrap"
          @update:model-value="update({ wrap: Boolean($event) })"
        />
      </designer-field>
    </div>
    <details v-if="!inherited" class="mt-2 border-t border-edge pt-2">
      <summary class="cursor-pointer text-ink">
        {{ trans('elements.tableElement.bordersLabel') }}
      </summary>
      <field-table-borders
        :model-value="borders"
        @update:model-value="updateBorders"
      />
    </details>
  </designer-field-group>
</template>
