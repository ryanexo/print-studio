<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TableProps } from '../../../elements/table/table-style'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import {
  buildTableLayout,
  computeMergeMap,
  resolveColumnWidthsMm,
} from '../../../elements/table/table-layout'
import { tableHeaderRows } from '../../../elements/table/table-structure'
import { normalizeTableProps } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import DesignerField from '../forms/designer-field.vue'
import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTable from './field-table.vue'
import {
  MINIMUM_PREVIEW_COLUMN_WIDTH,
  resolveTablePreviewLayout,
} from './table-preview-layout'
import { useTableColumnResize } from './use-table-column-resize'
import { useTableColumns } from './use-table-columns'
import { useTableHeaderSelection } from './use-table-header-selection'
import { useTableHeaders } from './use-table-headers'

const bem = useClassPrefix()
const props = defineProps<{
  bindings?: Record<string, string>
  node?: ElementNode
  widthOnly?: boolean
}>()
const model = defineModel<Record<string, unknown>>({ required: true })
const emit = defineEmits<{ commit: [] }>()
const ctx = useEditorContext()
const store = ctx.store()
const selectedColumn = ref(0)
const previewColumns = ref<HTMLTableColElement>()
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
const columnWidths = computed(() => {
  return resolveColumnWidthsMm(tableProps.value, props.node?.width ?? 120)
})
const previewLayout = computed(() => {
  return resolveTablePreviewLayout(columnWidths.value)
})
const previewRows = computed(() => {
  let resolved = tableProps.value
  if (
    props.node &&
    (props.bindings?.rows ||
      resolved.columns.some((column) => column.rowNumber))
  ) {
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
  commitText: commitHeaderText,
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
const { blockedColumn, resizeColumn } = useTableColumnResize({
  commit,
  getPixelsPerMm() {
    const width = previewColumns.value?.getBoundingClientRect().width ?? 0
    return previewLayout.value.pixelsPerMm(width)
  },
  onColumnSelect: setSelectedColumn,
  table: tableProps,
  widths: columnWidths,
  write: updateProps,
})
const { popupProps } = usePopupLayer(
  {},
  'popup',
  () => blockedColumn.value !== null,
)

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
  <div
    data-component="table-structure"
    class="flex w-full min-w-0 flex-col gap-2"
    :class="bem('table-structure')"
    data-table-structure
  >
    <form-block :title="trans('designer.tableStructure.headerSection')">
      <div
        class="flex flex-col min-w-0 gap-2"
        :class="bem('table-structure__section-content')"
      >
        <div
          v-if="!widthOnly"
          class="flex flex-wrap [gap:8px_16px]"
          :class="bem('table-structure__options')"
        >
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
        <div
          v-if="!widthOnly"
          class="flex flex-wrap gap-2"
          :class="bem('table-structure__toolbar')"
        >
          <t-button
            variant="outline"
            size="small"
            :title="trans('designer.tableStructure.addColumn')"
            @click="addColumn"
          >
            <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
            {{ trans('designer.tableStructure.addColumn') }}
          </t-button>
          <template v-if="tableProps.headerVisible !== false">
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
        <div
          data-test-part="table-structure__viewport"
          class="@container overflow-x-auto max-w-full"
          :class="bem('table-structure__viewport')"
        >
          <table
            data-component="table-structure__table"
            class="table-fixed border-collapse"
            :class="bem('table-structure__table')"
            :style="{
              '--table-preview-minimum-width': `${previewLayout.minimumWidth}px`,
              '--table-preview-minimum-column-width': `${MINIMUM_PREVIEW_COLUMN_WIDTH}px`,
              '--table-preview-reserved-width': `${previewLayout.reservedWidth}px`,
            }"
          >
            <colgroup ref="previewColumns">
              <col
                v-for="(ratio, index) in previewLayout.columnRatios"
                :key="index"
                :style="{ '--table-preview-column-ratio': ratio }"
              />
            </colgroup>
            <thead>
              <tr>
                <th
                  v-for="(column, index) in tableProps.columns"
                  :key="index"
                  class="relative"
                  :class="bem('table-structure__column')"
                  @dragover.prevent
                  @drop.prevent="!widthOnly && dropColumn(index)"
                >
                  <button
                    data-component="table-structure__column-button"
                    type="button"
                    class="flex-wrap flex items-center gap-2 w-full text-ink text-left bg-transparent border-0 cursor-pointer wrap-anywhere pr-2.5"
                    :class="bem('table-structure__column-button')"
                    :data-table-column-button="index"
                    :draggable="!widthOnly"
                    :aria-pressed="selectedColumnIndex === index"
                    @click="selectColumn(index)"
                    @dragstart="!widthOnly && (dragColumn = index)"
                    @dragend="dragColumn = null"
                  >
                    <icon name="table" class="h-3.5 w-3.5" />
                    <span>{{ columnLabel(index) }}</span>
                    <span
                      v-if="column.rowNumber"
                      class="w-full text-ink-dim text-compact"
                      :class="bem('table-structure__binding')"
                    >
                      {{ trans('designer.fieldTable.rowNumberLabel') }}
                    </span>
                    <span
                      v-else-if="column.bind"
                      class="w-full text-ink-dim text-compact"
                      :class="bem('table-structure__binding')"
                    >
                      {{ column.bind }}
                    </span>
                  </button>
                  <t-popup
                    v-if="index < tableProps.columns.length - 1"
                    v-bind="popupProps"
                    :visible="blockedColumn === index"
                    :content="trans('designer.tableStructure.resizeLimit')"
                    placement="top"
                  >
                    <button
                      data-test-part="table-structure__resize"
                      type="button"
                      class="absolute h-full border-0 text-ink-dim bg-transparent top-0 -right-1.75 [z-index:1] w-3.5 p-0 cursor-col-resize touch-none"
                      :class="bem('table-structure__resize')"
                      :aria-label="
                        trans('designer.tableStructure.resizeColumn')
                      "
                      :title="trans('designer.tableStructure.resizeColumn')"
                      @pointerdown.stop="resizeColumn($event, index)"
                      @click="selectColumn(index)"
                    >
                      <icon name="drag" class="h-3.5 w-3.5" />
                    </button>
                  </t-popup>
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
                      data-component="table-structure__header"
                      :data-selected="isHeaderSelected(rowIndex, colIndex)"
                      :colspan="headerSpan(rowIndex, colIndex).colspan"
                      :rowspan="headerSpan(rowIndex, colIndex).rowspan"
                      :data-header-row="rowIndex"
                      :data-header-col="colIndex"
                      :class="{
                        [bem('table-structure__header--selected')]:
                          isHeaderSelected(rowIndex, colIndex),
                      }"
                      @pointerdown="
                        !widthOnly &&
                        beginHeaderSelection($event, rowIndex, colIndex)
                      "
                    >
                      <span v-if="widthOnly">
                        {{ row[colIndex] || '\u00a0' }}
                      </span>
                      <div
                        v-else
                        data-component="table-structure__header-input"
                        :class="bem('table-structure__header-input')"
                        @click.shift="selectHeader(rowIndex, colIndex, true)"
                      >
                        <variable-text-field
                          :model-value="row[colIndex] ?? ''"
                          :aria-label="
                            trans('designer.tableStructure.headerCell', {
                              row: rowIndex + 1,
                              column: colIndex + 1,
                            })
                          "
                          @update:model-value="
                            (value: string | undefined) =>
                              setHeaderText(rowIndex, colIndex, value ?? '')
                          "
                          @focus="focusHeader(rowIndex, colIndex)"
                          @commit="commitHeaderText"
                        />
                      </div>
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
                    data-component="table-structure__data"
                    type="button"
                    class="flex items-center gap-2 w-full text-ink text-left bg-transparent border-0 cursor-pointer wrap-anywhere"
                    :class="bem('table-structure__data')"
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
      <div
        class="flex flex-col min-w-0 gap-2"
        :class="bem('table-structure__section-content')"
      >
        <field-table
          :props-object="model"
          :bindings="bindings"
          table-mode="columns"
          :column-index="selectedColumnIndex"
          :width-only="widthOnly"
          embedded
          @update:props-object="updateProps($event)"
          @commit="commit"
        >
          <template #column-actions>
            <t-button
              size="small"
              variant="text"
              shape="square"
              :title="trans('designer.tableStructure.moveLeft')"
              :aria-label="trans('designer.tableStructure.moveLeft')"
              :disabled="selectedColumnIndex === 0"
              @click="moveColumn(selectedColumnIndex, selectedColumnIndex - 1)"
            >
              <icon name="arrow-right" class="h-3.5 w-3.5 rotate-180" />
            </t-button>
            <t-button
              size="small"
              variant="text"
              shape="square"
              :title="trans('designer.tableStructure.moveRight')"
              :aria-label="trans('designer.tableStructure.moveRight')"
              :disabled="selectedColumnIndex === tableProps.columns.length - 1"
              @click="moveColumn(selectedColumnIndex, selectedColumnIndex + 1)"
            >
              <icon name="arrow-right" class="h-3.5 w-3.5" />
            </t-button>
            <t-button
              size="small"
              variant="text"
              theme="danger"
              shape="square"
              :title="trans('designer.fieldTable.deleteColumnTitle')"
              :aria-label="trans('designer.fieldTable.deleteColumnTitle')"
              @click="removeColumn"
            >
              <icon name="trash" class="h-3.5 w-3.5" />
            </t-button>
          </template>
        </field-table>
      </div>
    </form-block>
  </div>
</template>

<style scoped>
[data-component='table-structure'] {
  container-type: inline-size;
}

[data-component='table-structure__table'] {
  --table-preview-border-width: 1px;
  --table-preview-columns-width: calc(
    var(--table-preview-width) - var(--table-preview-border-width)
  );
  --table-preview-width: max(100cqi, var(--table-preview-minimum-width));
  width: var(--table-preview-width);
}

[data-component='table-structure__table'] col {
  width: calc(
    var(--table-preview-minimum-column-width) +
      (
        var(--table-preview-columns-width) - var(--table-preview-reserved-width)
      ) *
      var(--table-preview-column-ratio)
  );
}

[data-component='table-structure__header'][data-selected='true'] {
  background: var(--td-brand-color-light);
  box-shadow: inset 0 0 0 1px var(--td-brand-color);
}
[data-component='table-structure__header'][data-selected='true']
  [data-component='table-structure__header-input']
  :deep([data-component='variable-text']) {
  background: transparent;
}

[data-component='table-structure__table'] th,
[data-component='table-structure__table'] td {
  padding: 4px;
  border: var(--table-preview-border-width) solid var(--color-edge);
  font-weight: normal;
}
[data-component='table-structure__column-button'],
[data-component='table-structure__data'] {
  min-height: 28px;
  padding: 4px;
}
[data-component='table-structure__column-button'][aria-pressed='true'] {
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}

[data-component='table-structure__header-input']
  :deep([data-component='variable-text']) {
  background: var(--td-bg-color-specialcomponent);
}
[data-component='table-structure__header-input']
  :deep([data-component='variable-text__editor']) {
  font: inherit;
}
</style>
