<script setup lang="ts">
import { computed } from 'vue'

import type {
  TableCellOverride,
  TableColumn,
  TableProps,
} from '@/elements/table/table-style'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import { resolveTableHeaderStyle } from '@/elements/table/table-cell-style'
import { trans } from '@/locales/runtime'

import DesignerFieldGroup from '../forms/designer-field-group.vue'
import DesignerField from '../forms/designer-field.vue'
import FieldBoolean from './field-boolean.vue'
import FieldColor from './field-color.vue'

const props = defineProps<{ column: TableColumn; tableProps: TableProps }>()
const model = defineModel<TableCellOverride>()
const emit = defineEmits<{ commit: [] }>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const style = computed(() => {
  return resolveTableHeaderStyle(props.tableProps, {
    ...props.column,
    headerStyle: model.value,
  })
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

function setInherited(value: boolean | undefined): void {
  model.value = value ? undefined : { ...style.value }
  emit('commit')
}

function update(patch: TableCellOverride): void {
  model.value = { ...style.value, ...patch }
  emit('commit')
}
</script>

<template>
  <designer-field-group
    class="table-header-style"
    :label="trans('designer.fieldTable.headerStyleLabel')"
    variant="inset"
  >
    <designer-field
      :label="trans('designer.fieldTable.inheritHeaderStyleLabel')"
    >
      <field-boolean :model-value="!model" @update:model-value="setInherited" />
    </designer-field>
    <div v-if="model" class="table-header-style__grid">
      <designer-field
        :label="trans('designer.fieldTable.backgroundTitle')"
        stacked
      >
        <field-color
          :model-value="style.background"
          allow-none
          @update:model-value="update({ background: String($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.textColorLabel')"
        stacked
      >
        <field-color
          :model-value="style.color"
          @update:model-value="update({ color: String($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.fontFamilyLabel')"
        stacked
      >
        <t-select
          :model-value="style.fontFamily"
          :options="FONT_FAMILIES"
          :popup-props="popupProps"
          @popup-visible-change="onVisibleChange"
          @update:model-value="update({ fontFamily: String($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.fontSizeLabel')"
        stacked
      >
        <t-input-number
          :model-value="style.fontSize"
          :min="4"
          :max="60"
          :step="0.5"
          :suffix="trans('elements.tableElement.fontSizeUnit')"
          @update:model-value="update({ fontSize: Number($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.headerAlignLabel')"
        stacked
      >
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
      <designer-field
        :label="trans('elements.tableElement.headerVAlignLabel')"
        stacked
      >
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
      <designer-field
        :label="trans('elements.tableElement.headerPaddingLabel')"
        stacked
      >
        <t-input-number
          :model-value="style.paddingMm"
          :min="0"
          :max="10"
          :step="0.5"
          :suffix="trans('elements.tableElement.distanceUnit')"
          @update:model-value="update({ paddingMm: Number($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.headerBoldLabel')"
        stacked
      >
        <field-boolean
          :model-value="style.bold"
          @update:model-value="update({ bold: Boolean($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.headerWrapLabel')"
        stacked
      >
        <field-boolean
          :model-value="style.wrap"
          @update:model-value="update({ wrap: Boolean($event) })"
        />
      </designer-field>
    </div>
  </designer-field-group>
</template>

<style scoped>
.table-header-style__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}
@container (max-width: 300px) {
  .table-header-style__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
