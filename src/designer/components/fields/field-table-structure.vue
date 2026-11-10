<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableProps } from '@/elements/table/table-style'

import { BaseDialog } from '@/components/base-dialog'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import FormBlock from '@/designer/components/ui/form-block.vue'
import Icon from '@/designer/components/ui/icon.vue'
import { useRestoredUiState } from '@/designer/composables/use-restored-ui-state'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  buildTableLayout,
  computeMergeMap,
  resolveColumnWidthsMm,
} from '@/elements/table/table-layout'
import { tableHeaderRows } from '@/elements/table/table-structure'
import { normalizeTableProps } from '@/elements/table/table-style'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTableMergeRules from './field-table-merge-rules.vue'
import FieldTable from './field-table.vue'
import { useTableColumnResize } from './use-table-column-resize'
import { useTableColumns } from './use-table-columns'
import { useTableHeaderSelection } from './use-table-header-selection'
import { useTableHeaders } from './use-table-headers'

const props = defineProps<{
  bindings?: Record<string, string>
  node?: ElementNode
  widthOnly?: boolean
}>()
const model = defineModel<Record<string, unknown>>({ required: true })
const emit = defineEmits<{ commit: [] }>()
const ctx = useEditorContext()
const store = ctx.store()
const headerModeGroup = useId()
const selectedColumn = ref(0)
const advancedColumn = ref(false)
const tableProps = computed(() => {
  return normalizeTableProps(model.value) as unknown as TableProps
})
const headerRows = computed(() => {
  return tableHeaderRows(tableProps.value)
})
const headerMap = computed(() => {
  return computeMergeMap(
    tableProps.value.columns.map((column) => {
      return { ...column, mergeSame: false }
    }),
    headerRows.value,
    tableProps.value.headerMerges,
  )
})
const modeOptions = computed(() => {
  return [
    { label: trans('designer.tableStructure.singleHeader'), value: 'single' },
    { label: trans('designer.tableStructure.customHeader'), value: 'custom' },
  ]
})
const columnWidths = computed(() => {
  return resolveColumnWidthsMm(tableProps.value, props.node?.width ?? 120)
})
const totalColumnWidth = computed(() => {
  return (
    columnWidths.value.reduce((total, width) => {
      return total + width
    }, 0) || 1
  )
})
const minimumTableWidth = computed(() => {
  return Math.max(
    280,
    ...columnWidths.value.map((width) => {
      return (80 * totalColumnWidth.value) / width
    }),
  )
})
const previewRows = computed(() => {
  let resolved = tableProps.value
  if (props.node && props.bindings?.rows) {
    const warnings = new WarningCollector()
    const context = createDataContext(buildSampleInput(store.document.data))
    context.elements = ctx.elements
    const node = resolveElementNode(
      { ...props.node, props: model.value },
      context,
      warnings,
    )
    resolved = normalizeTableProps(node.props) as unknown as TableProps
  }
  return buildTableLayout(
    {
      ...resolved,
      headerVisible: false,
      summary: { ...resolved.summary, enabled: false },
    },
    {
      elementHeightMm: 40,
      elementWidthMm: props.node?.width ?? 120,
      rows: resolved.rows.slice(0, 3),
    },
  ).rows
})
const selectedColumnIndex = computed(() => {
  return Math.min(
    selectedColumn.value,
    Math.max(0, tableProps.value.columns.length - 1),
  )
})
const columnCount = computed(() => tableProps.value.columns.length)
const headerMerges = computed(() => tableProps.value.headerMerges ?? [])
const {
  begin: beginHeaderSelection,
  clear: clearHeaderSelection,
  contains: isHeaderSelected,
  focus: focusHeader,
  select: selectHeader,
  selection: headerSelection,
} = useTableHeaderSelection({
  columnCount,
  merges: headerMerges,
  onColumnSelect: setSelectedColumn,
  rows: headerRows,
})
const {
  addRow: addHeaderRow,
  canMerge: canMergeSelection,
  canSplit: canSplitSelection,
  changeMode,
  commitText: commitHeaderText,
  confirmSingle,
  confirmSingleHeader,
  isCustom,
  mergeSelection,
  removeRow: removeHeaderRow,
  setText: setHeaderText,
  splitSelection,
} = useTableHeaders({
  clearSelection: clearHeaderSelection,
  commit,
  getInput: () => buildSampleInput(store.document.data),
  getRowsBinding: () => props.bindings?.rows,
  onBlocked: showMergeProtected,
  selection: headerSelection,
  table: tableProps,
  write: updateProps,
})
const {
  addColumn: insertColumn,
  dragColumnIndex: dragColumn,
  moveColumn: reorderColumn,
  onColumnDrop: dropColumn,
  removeColumn: deleteColumn,
} = useTableColumns({
  createColumn(number) {
    return {
      align: 'left',
      title: trans('designer.fieldTable.defaultColumnTitle', {
        columnNumber: number,
      }),
      width: 1,
    }
  },
  getProps: () => tableProps.value,
  onBlocked: showMergeProtected,
  write(value) {
    updateProps({ ...value })
    clearHeaderSelection()
    commit()
  },
})
const { resizeColumn } = useTableColumnResize({
  commit,
  onColumnSelect: setSelectedColumn,
  table: tableProps,
  widths: columnWidths,
  write: updateProps,
})

function updateProps(patch: Record<string, unknown>): void {
  if (props.widthOnly) {
    const columns = patch.columns as TableProps['columns'] | undefined
    if (columns) {
      model.value = {
        ...model.value,
        columns: tableProps.value.columns.map((column, index) => {
          return {
            ...column,
            width: columns[index]?.width ?? column.width,
            widthMode: columns[index]?.widthMode ?? column.widthMode,
          }
        }),
      }
    }
    return
  }
  model.value = { ...model.value, ...patch }
}

function showMergeProtected(): void {
  store.ui.toast(trans('designer.tableStructure.mergeProtected'))
}

function setSelectedColumn(index: number): void {
  selectedColumn.value = index
}

function addColumn(): void {
  if (insertColumn()) {
    selectedColumn.value = tableProps.value.columns.length - 1
  }
}

function removeColumn(): void {
  deleteColumn(selectedColumnIndex.value)
}

function moveColumn(from: number, to: number): void {
  if (reorderColumn(from, to)) {
    selectedColumn.value = to
  }
}

function commit(): void {
  emit('commit')
}

function columnLabel(index: number): string {
  return trans('designer.tableStructure.columnLabel', { number: index + 1 })
}

function headerSpan(
  row: number,
  col: number,
): { colspan: number; rowspan: number } {
  return (
    headerMap.value.spans.get(`${row}:${col}`) ?? { colspan: 1, rowspan: 1 }
  )
}

function selectColumn(index: number): void {
  selectedColumn.value = index
  clearHeaderSelection()
}

useRestoredUiState('column', (column) => {
  selectedColumn.value = column ?? 0
})
</script>

<template>
  <div class="table-structure">
    <form-block :title="trans('designer.tableStructure.headerSection')">
      <div class="table-structure__section-content">
        <div v-if="!widthOnly" class="table-structure__options">
          <designer-field :label="trans('designer.tableStructure.headerMode')">
            <t-radio-group
              :key="`${isCustom}:${confirmSingle}`"
              :name="headerModeGroup"
              :value="isCustom ? 'custom' : 'single'"
              :options="modeOptions"
              theme="button"
              variant="default-filled"
              @change="changeMode"
            />
          </designer-field>
          <designer-field
            :label="trans('elements.tableElement.showHeaderLabel')"
          >
            <field-boolean
              :model-value="tableProps.headerVisible !== false"
              @update:model-value="model = { ...model, headerVisible: $event }"
              @commit="commit"
            />
          </designer-field>
        </div>
        <div v-if="!widthOnly" class="table-structure__toolbar">
          <t-button
            variant="outline"
            size="small"
            :title="trans('designer.tableStructure.addColumn')"
            @click="addColumn"
          >
            <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
            {{ trans('designer.tableStructure.addColumn') }}
          </t-button>
          <template v-if="isCustom && tableProps.headerVisible !== false">
            <t-button variant="outline" size="small" @click="addHeaderRow">
              <template #icon>
                <icon name="plus" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.tableStructure.addHeaderRow') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!headerSelection || headerRows.length <= 1"
              @click="removeHeaderRow"
            >
              <template #icon>
                <icon name="minus" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.tableStructure.removeHeaderRow') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!canMergeSelection"
              @click="mergeSelection"
            >
              <template #icon>
                <icon name="merge" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.tableStructure.mergeSelection') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!canSplitSelection"
              @click="splitSelection"
            >
              <template #icon>
                <icon name="split" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.tableStructure.splitSelection') }}
            </t-button>
          </template>
        </div>
        <div class="table-structure__viewport">
          <table
            class="table-structure__table"
            :style="{ minWidth: `${minimumTableWidth}px` }"
          >
            <colgroup>
              <col
                v-for="(width, index) in columnWidths"
                :key="index"
                :style="{ width: `${(width / totalColumnWidth) * 100}%` }"
              />
            </colgroup>
            <thead>
              <tr>
                <th
                  v-for="(column, index) in tableProps.columns"
                  :key="index"
                  class="table-structure__column"
                  @dragover.prevent
                  @drop.prevent="!widthOnly && dropColumn(index)"
                >
                  <button
                    type="button"
                    class="table-structure__column-button"
                    :draggable="!widthOnly"
                    :aria-pressed="selectedColumnIndex === index"
                    @click="selectColumn(index)"
                    @dragstart="!widthOnly && (dragColumn = index)"
                    @dragend="dragColumn = null"
                  >
                    <icon name="table" class="h-3.5 w-3.5" />
                    <span>{{ columnLabel(index) }}</span>
                    <span v-if="column.bind" class="table-structure__binding">
                      {{ column.bind }}
                    </span>
                  </button>
                  <button
                    v-if="index < tableProps.columns.length - 1"
                    type="button"
                    class="table-structure__resize"
                    :aria-label="trans('designer.tableStructure.resizeColumn')"
                    :title="trans('designer.tableStructure.resizeColumn')"
                    @pointerdown.stop="resizeColumn($event, index)"
                    @click="selectColumn(index)"
                  >
                    <icon name="drag" class="h-3.5 w-3.5" />
                  </button>
                </th>
              </tr>
              <template v-if="tableProps.headerVisible !== false">
                <tr v-for="(row, rowIndex) in headerRows" :key="rowIndex">
                  <template
                    v-for="(_, colIndex) in tableProps.columns"
                    :key="colIndex"
                  >
                    <th
                      v-if="!headerMap.covered.has(`${rowIndex}:${colIndex}`)"
                      :colspan="headerSpan(rowIndex, colIndex).colspan"
                      :rowspan="headerSpan(rowIndex, colIndex).rowspan"
                      :data-header-row="rowIndex"
                      :data-header-col="colIndex"
                      :class="{
                        'table-structure__header--selected': isHeaderSelected(
                          rowIndex,
                          colIndex,
                        ),
                      }"
                      @pointerdown="
                        !widthOnly &&
                        beginHeaderSelection($event, rowIndex, colIndex)
                      "
                    >
                      <span v-if="widthOnly">
                        {{ row[colIndex] || '\u00a0' }}
                      </span>
                      <input
                        v-else
                        class="table-structure__header-input"
                        :value="row[colIndex] ?? ''"
                        :aria-label="
                          trans('designer.tableStructure.headerCell', {
                            row: rowIndex + 1,
                            column: colIndex + 1,
                          })
                        "
                        @input="
                          setHeaderText(
                            rowIndex,
                            colIndex,
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @focus="focusHeader(rowIndex, colIndex)"
                        @click.shift="selectHeader(rowIndex, colIndex, true)"
                        @blur="commitHeaderText"
                      />
                    </th>
                  </template>
                </tr>
              </template>
            </thead>
            <tbody>
              <tr v-for="(row, rowIndex) in previewRows" :key="rowIndex">
                <td
                  v-for="cell in row.cells"
                  :key="cell.col"
                  :colspan="cell.colSpan"
                  :rowspan="cell.rowSpan"
                >
                  <button
                    type="button"
                    class="table-structure__data"
                    :aria-label="columnLabel(cell.col)"
                    @click="selectColumn(cell.col)"
                  >
                    <icon name="table" class="h-3.5 w-3.5 shrink-0" />
                    {{ cell.text || '\u00a0' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </form-block>
    <form-block
      v-if="tableProps.columns.length"
      :title="trans('designer.tableStructure.columnSection')"
    >
      <div class="table-structure__section-content">
        <div class="table-structure__selection">
          <span>
            {{
              trans('designer.tableStructure.columnSettings', {
                number: selectedColumnIndex + 1,
              })
            }}
          </span>
          <t-button
            v-if="!widthOnly"
            variant="text"
            shape="square"
            :title="trans('designer.tableStructure.advancedColumn')"
            :aria-label="trans('designer.tableStructure.advancedColumn')"
            :aria-expanded="advancedColumn"
            @click="advancedColumn = !advancedColumn"
          >
            <icon name="sliders" class="h-3.5 w-3.5" />
          </t-button>
          <t-button
            v-if="!widthOnly"
            variant="text"
            shape="square"
            :title="trans('designer.tableStructure.moveLeft')"
            :aria-label="trans('designer.tableStructure.moveLeft')"
            :disabled="selectedColumnIndex === 0"
            @click="moveColumn(selectedColumnIndex, selectedColumnIndex - 1)"
          >
            <icon name="undo" class="h-3.5 w-3.5" />
          </t-button>
          <t-button
            v-if="!widthOnly"
            variant="text"
            shape="square"
            :title="trans('designer.tableStructure.moveRight')"
            :aria-label="trans('designer.tableStructure.moveRight')"
            :disabled="selectedColumnIndex === tableProps.columns.length - 1"
            @click="moveColumn(selectedColumnIndex, selectedColumnIndex + 1)"
          >
            <icon name="redo" class="h-3.5 w-3.5" />
          </t-button>
          <t-button
            v-if="!widthOnly"
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('designer.fieldTable.deleteColumnTitle')"
            :aria-label="trans('designer.fieldTable.deleteColumnTitle')"
            @click="removeColumn"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </div>
        <field-table
          v-if="tableProps.columns.length"
          :props-object="model"
          :bindings="bindings"
          table-mode="columns"
          :column-index="selectedColumnIndex"
          :width-only="widthOnly"
          embedded
          :expanded="advancedColumn"
          @update:props-object="updateProps($event)"
          @commit="commit"
        />
      </div>
    </form-block>
    <field-table-merge-rules
      v-if="!widthOnly"
      :props-object="model"
      :bindings="bindings"
      @update:props-object="model = $event"
      @commit="commit"
    />
    <base-dialog
      v-if="confirmSingle"
      :visible="confirmSingle"
      :title="trans('designer.tableStructure.switchTitle')"
      :confirm-btn="trans('designer.tableStructure.switchConfirm')"
      :width="400"
      @confirm="confirmSingleHeader"
      @cancel="confirmSingle = false"
      @close="confirmSingle = false"
    >
      {{ trans('designer.tableStructure.switchWarning') }}
    </base-dialog>
  </div>
</template>

<style scoped>
.table-structure {
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  gap: 12px;
  container-type: inline-size;
}
.table-structure__options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.table-structure__section-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 12px;
}
.table-structure__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.table-structure__column {
  position: relative;
}
.table-structure__resize {
  position: absolute;
  top: 0;
  right: -7px;
  z-index: 1;
  width: 14px;
  height: 100%;
  padding: 0;
  border: 0;
  color: var(--color-ink-dim);
  background: transparent;
  cursor: col-resize;
  touch-action: none;
}
.table-structure__header--selected {
  background: var(--td-brand-color-light);
  box-shadow: inset 0 0 0 1px var(--td-brand-color);
}
.table-structure__header--selected .table-structure__header-input {
  background: transparent;
}
.table-structure__viewport {
  overflow-x: auto;
  max-width: 100%;
}
.table-structure__table {
  width: 100%;
  min-width: 280px;
  table-layout: fixed;
  border-collapse: collapse;
}
.table-structure__table th,
.table-structure__table td {
  padding: 4px;
  border: 1px solid var(--color-edge);
  font-weight: normal;
}
.table-structure__column-button,
.table-structure__data {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-height: 28px;
  padding: 4px;
  color: var(--color-ink);
  text-align: left;
  background: transparent;
  border: 0;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.table-structure__column-button[aria-pressed='true'] {
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.table-structure__column-button {
  flex-wrap: wrap;
  padding-right: 10px;
}
.table-structure__binding {
  width: 100%;
  color: var(--color-ink-dim);
  font-size: 11px;
}
.table-structure__selection {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.table-structure__header-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 32px;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: var(--color-panel-3);
  color: var(--color-ink);
  font: inherit;
}
.table-structure__header-input:focus {
  outline: 2px solid var(--td-brand-color);
  outline-offset: -2px;
}
.table-structure :deep(.field-table__entry--sortable) {
  padding: 0;
  border: 0;
}
.table-structure :deep(.field-table__entry--wide .field-table__entry-body),
.table-structure :deep(.field-table__entry--wide .field-table__advanced) {
  grid-template-columns: minmax(0, 1fr);
}
@container (min-width: 520px) {
  .table-structure :deep(.field-table__entry--wide .field-table__entry-body),
  .table-structure :deep(.field-table__entry--wide .field-table__advanced) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
