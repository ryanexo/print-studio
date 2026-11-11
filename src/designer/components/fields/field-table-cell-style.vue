<script setup lang="ts">
import { computed } from 'vue'

import type { TableCellOverride } from '@/elements/table/table-style'

import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'
import FieldColor from './field-color.vue'

const model = defineModel<TableCellOverride>()
const emit = defineEmits<{ commit: [] }>()
const alignOptions = computed(() =>
  ['left', 'center', 'right'].map((value) => {
    return { label: trans(`designer.fieldTable.${value}AlignOption`), value }
  }),
)

function update(patch: Partial<TableCellOverride>): void {
  model.value = { ...model.value, ...patch }
  emit('commit')
}

function reset(): void {
  model.value = undefined
  emit('commit')
}
</script>

<template>
  <details class="table-cell-style">
    <summary>
      {{
        trans('designer.elementWorkspace.cellStyleSummary', {
          inheritance: trans(
            model
              ? 'designer.elementWorkspace.customize'
              : 'designer.elementWorkspace.inherit',
          ),
        })
      }}
    </summary>
    <div class="table-cell-style__fields">
      <designer-field
        :label="trans('elements.tableElement.fontSizeLabel')"
        stacked
      >
        <t-input-number
          :model-value="model?.fontSize"
          :min="4"
          :max="60"
          :step="0.5"
          @update:model-value="
            update({ fontSize: $event == null ? undefined : Number($event) })
          "
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.headerAlignLabel')"
        stacked
      >
        <t-select
          :model-value="model?.align"
          :options="alignOptions"
          clearable
          @update:model-value="
            update({
              align: ($event || undefined) as TableCellOverride['align'],
            })
          "
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.summaryColorLabel')"
        stacked
      >
        <field-color
          :model-value="model?.color"
          @update:model-value="update({ color: String($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.summaryBackgroundLabel')"
        stacked
      >
        <field-color
          :model-value="model?.background"
          allow-none
          @update:model-value="update({ background: String($event) })"
        />
      </designer-field>
      <designer-field
        :label="trans('elements.tableElement.summaryBoldLabel')"
        stacked
      >
        <t-switch
          :model-value="model?.bold ?? false"
          @update:model-value="update({ bold: Boolean($event) })"
        />
      </designer-field>
      <t-button variant="text" @click="reset">
        {{ trans('designer.elementWorkspace.reset') }}
      </t-button>
    </div>
  </details>
</template>

<style scoped>
.table-cell-style {
  margin-top: 8px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  padding: 10px;
}
.table-cell-style summary {
  cursor: pointer;
  color: var(--color-ink-dim);
}
.table-cell-style__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}
</style>
