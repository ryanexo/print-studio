<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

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
import { resolveColumnWidthsMm } from '../../../elements/table/table-layout'
import { normalizeTableProps } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import DesignerField from '../forms/designer-field.vue'
import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTable from './field-table.vue'
import {
  buildTablePreviewRows,
  MINIMUM_PREVIEW_COLUMN_WIDTH,
  resolveTablePreviewLayout,
} from './table-preview-layout'
import { useTableColumnResize } from './use-table-column-resize'
import { useTableColumns } from './use-table-columns'
import { useTableGrid } from './use-table-grid'
import { dataCellAddress, useTableGridEditor } from './use-table-grid-editor'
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
const gridElement = ref<HTMLTableElement>()
const tableProps = computed(() => {
  return normalizeTableProps(model.value) as unknown as TableProps
})
const dynamic = computed(() => Boolean(props.bindings?.rows))
const bodyEditable = computed(() => !props.widthOnly && !dynamic.value)
const columnWidths = computed(() => {
  return resolveColumnWidthsMm(tableProps.value, props.node?.width ?? 120)
})
const previewLayout = computed(() => {
  return resolveTablePreviewLayout(columnWidths.value)
})
const previewRows = computed(() => {
  if (bodyEditable.value) {
    return []
  }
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
  return buildTablePreviewRows(
    resolved,
    props.node?.width ?? 120,
    Boolean(props.widthOnly),
  )
})
const selectedColumnIndex = computed(() => {
  return Math.min(
    selectedColumn.value,
    Math.max(0, tableProps.value.columns.length - 1),
  )
})
const grid = useTableGrid({
  bodyEditable,
  commit,
  onColumnSelect: setSelectedColumn,
  table: tableProps,
  write: updateProps,
})
const {
  addBodyRow,
  bodyMap,
  bodyRows,
  canMerge,
  canSplit,
  headerCount,
  headerMap,
  headerRows,
  headerSelection,
  localRange,
  region,
  removeBodyRow,
  rowCount,
} = grid
const {
  activeText,
  address,
  beginSelection,
  bodyCell,
  commitText,
  editBodyCell,
  inlineEditing,
  resetEditing,
  scrollSelection,
  selectBodyCell,
  setInlineEditor,
} = useTableGridEditor({ bodyEditable, grid, table: gridElement })
const {
  addRow: addHeaderRow,
  commitText: commitHeaderText,
  removeRow: removeHeaderRow,
  setText: setHeaderText,
} = useTableHeaders({
  clearSelection: grid.clear,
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
    grid.clear()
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
const canAddRow = computed(() =>
  Boolean(region.value && tableProps.value.columns.length),
)
const canRemoveRow = computed(() => {
  return Boolean(
    localRange.value && (region.value !== 'header' || headerCount.value > 1),
  )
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
  resetEditing()
  if (insertColumn()) {
    void nextTick(() => {
      selectedColumn.value = tableProps.value.columns.length - 1
    })
  }
}

function removeColumn(): void {
  resetEditing()
  deleteColumn(selectedColumnIndex.value)
}

function moveColumn(from: number, to: number): void {
  resetEditing()
  if (reorderColumn(from, to)) {
    selectedColumn.value = to
  }
}

function commit(): void {
  emit('commit')
}

async function setHeaderVisible(visible: boolean | undefined): Promise<void> {
  if (visible === undefined) {
    return
  }
  if (resetEditing()) {
    await nextTick()
  }
  updateProps({ headerVisible: visible })
  commit()
}

function columnLabel(index: number): string {
  return trans('designer.tableStructure.columnLabel', { number: index + 1 })
}

function selectColumn(index: number): void {
  resetEditing()
  selectedColumn.value = index
  grid.clear()
}

function beginHeaderSelection(
  event: PointerEvent,
  row: number,
  col: number,
): void {
  if (event.button === 0) {
    resetEditing()
    grid.begin(event, row, col)
  }
}

function selectHeader(row: number, col: number, extend: boolean): void {
  resetEditing()
  grid.select(row, col, extend)
}

function focusHeader(row: number, col: number): void {
  resetEditing()
  grid.focus(row, col)
}

function addRow(): void {
  resetEditing()
  if (!canAddRow.value) {
    return
  }
  const area = region.value
  if (area === 'header') {
    addHeaderRow()
  } else {
    addBodyRow()
  }
  void nextTick(() => {
    const lastRow =
      area === 'header' ? headerCount.value - 1 : rowCount.value - 1
    grid.select(lastRow, area === 'header' ? selectedColumnIndex.value : 0)
    scrollSelection()
  })
}

function removeRow(): void {
  resetEditing()
  const range = localRange.value
  if (!range || !canRemoveRow.value) {
    return
  }
  if (region.value === 'header') {
    removeHeaderRow()
  } else {
    removeBodyRow(range.row)
  }
}

function mergeSelection(): void {
  resetEditing()
  grid.mergeSelection()
}

function splitSelection(): void {
  resetEditing()
  grid.splitSelection()
}

useRestoredUiState('column', (column) => {
  selectedColumn.value = column ?? 0
})

onBeforeUnmount(commitHeaderText)
</script>

<template>
  <div
    data-component="table-structure"
    class="flex w-full min-w-0 flex-col gap-2"
    :class="bem('table-structure')"
    data-table-structure
  >
    <form-block
      :title="
        trans(
          widthOnly
            ? 'designer.tableStructure.headerSection'
            : 'designer.tableStructure.gridSection',
        )
      "
    >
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
              @update:model-value="setHeaderVisible"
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
          <t-button
            v-if="bodyEditable || headerCount"
            variant="outline"
            size="small"
            :disabled="!canAddRow"
            @click="addRow"
          >
            <template #icon>
              <icon name="plus" class="h-3.5 w-3.5" />
            </template>
            {{
              trans(
                region === 'header'
                  ? 'designer.tableStructure.addHeaderRow'
                  : 'designer.tableStructure.addBodyRow',
              )
            }}
          </t-button>
          <t-button
            v-if="bodyEditable || headerCount"
            variant="outline"
            size="small"
            :disabled="!canRemoveRow"
            @click="removeRow"
          >
            <template #icon>
              <icon name="minus" class="h-3.5 w-3.5" />
            </template>
            {{
              trans(
                region === 'header'
                  ? 'designer.tableStructure.removeHeaderRow'
                  : 'designer.tableStructure.removeBodyRow',
              )
            }}
          </t-button>
          <t-button
            variant="outline"
            size="small"
            :disabled="!canMerge"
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
            :disabled="!canSplit"
            @click="splitSelection"
          >
            <template #icon>
              <icon name="split" class="h-3.5 w-3.5" />
            </template>
            {{ trans('designer.tableStructure.splitSelection') }}
          </t-button>
        </div>
        <div
          v-if="bodyEditable"
          data-test-part="table-rows__formula"
          class="flex min-w-0 items-center gap-2"
        >
          <span
            data-test-part="table-rows__address"
            class="w-12 shrink-0 text-center tabular-nums text-accent"
          >
            {{ address }}
          </span>
          <variable-text-field
            v-if="!inlineEditing"
            v-model="activeText"
            :disabled="!bodyCell"
            :aria-label="trans('designer.fieldTable.cellContent')"
            :placeholder="trans('designer.fieldTable.selectCell')"
            @commit="commitText"
          />
        </div>
        <p
          v-else-if="!widthOnly"
          class="text-ink-dim text-xs"
          data-test-part="table-grid-sample-hint"
        >
          {{ trans('designer.tableStructure.sampleHint') }}
        </p>
        <div
          data-test-part="table-structure__viewport"
          class="@container overflow-x-auto max-w-full"
          :class="bem('table-structure__viewport')"
        >
          <table
            ref="gridElement"
            data-component="table-structure__table"
            class="table-fixed border-collapse outline-none focus-visible:[outline:2px_solid_var(--td-brand-color)] focus-visible:[outline-offset:-2px]"
            :class="bem('table-structure__table')"
            :role="widthOnly ? undefined : 'grid'"
            :tabindex="widthOnly ? undefined : 0"
            :aria-label="
              widthOnly
                ? undefined
                : trans('designer.tableStructure.gridSection')
            "
            data-table-edit-grid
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
              <template v-if="headerCount">
                <tr v-for="(row, rowIndex) in headerRows" :key="rowIndex">
                  <template
                    v-for="(_, colIndex) in tableProps.columns"
                    :key="colIndex"
                  >
                    <th
                      v-if="!headerMap.covered.has(`${rowIndex}:${colIndex}`)"
                      data-component="table-structure__header"
                      :data-selected="grid.contains(rowIndex, colIndex)"
                      :colspan="
                        grid.span('header', rowIndex, colIndex)?.colspan
                      "
                      :rowspan="
                        grid.span('header', rowIndex, colIndex)?.rowspan
                      "
                      :role="widthOnly ? undefined : 'gridcell'"
                      :aria-selected="
                        widthOnly
                          ? undefined
                          : grid.contains(rowIndex, colIndex)
                      "
                      :data-grid-row="widthOnly ? undefined : rowIndex"
                      :data-grid-col="widthOnly ? undefined : colIndex"
                      :data-header-row="rowIndex"
                      :data-header-col="colIndex"
                      :class="{
                        [bem('table-structure__header--selected')]:
                          grid.contains(rowIndex, colIndex),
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
            <tbody v-if="bodyEditable" data-test-part="table-grid-body">
              <tr v-for="(row, rowIndex) in bodyRows" :key="rowIndex">
                <template
                  v-for="(_, colIndex) in tableProps.columns"
                  :key="colIndex"
                >
                  <td
                    v-if="!bodyMap.covered.has(`${rowIndex}:${colIndex}`)"
                    data-component="table-structure__body-cell"
                    class="cursor-cell wrap-anywhere text-xs"
                    :class="bem('table-structure__body-cell')"
                    :colspan="grid.span('body', rowIndex, colIndex)?.colspan"
                    :rowspan="grid.span('body', rowIndex, colIndex)?.rowspan"
                    :data-grid-row="headerCount + rowIndex"
                    :data-grid-col="colIndex"
                    role="gridcell"
                    :aria-label="dataCellAddress(rowIndex, colIndex)"
                    :aria-selected="
                      grid.contains(headerCount + rowIndex, colIndex)
                    "
                    :data-selected="
                      grid.contains(headerCount + rowIndex, colIndex)
                    "
                    @pointerdown.prevent="
                      beginSelection($event, headerCount + rowIndex, colIndex)
                    "
                    @click="
                      selectBodyCell($event, headerCount + rowIndex, colIndex)
                    "
                    @dblclick="editBodyCell(headerCount + rowIndex, colIndex)"
                  >
                    <div
                      v-if="
                        inlineEditing &&
                        bodyCell?.row === rowIndex &&
                        bodyCell?.col === colIndex
                      "
                      @pointerdown.stop
                      @click.stop
                      @dblclick.stop
                    >
                      <variable-text-field
                        :ref="setInlineEditor"
                        v-model="activeText"
                        :aria-label="trans('designer.fieldTable.cellContent')"
                        @commit="commitText"
                        @leave="resetEditing"
                      />
                    </div>
                    <variable-text-preview
                      v-else-if="row[colIndex]?.includes('{{')"
                      :text="row[colIndex]"
                    />
                    <span v-else>{{ row[colIndex] || '\u00a0' }}</span>
                  </td>
                </template>
              </tr>
              <tr v-if="!bodyRows.length && tableProps.columns.length">
                <td
                  :colspan="tableProps.columns.length"
                  class="text-center text-ink-dim text-xs"
                >
                  {{ trans('designer.tableStructure.emptyBodyHint') }}
                </td>
              </tr>
            </tbody>
            <tbody v-else data-test-part="table-grid-samples">
              <tr v-for="(row, rowIndex) in previewRows" :key="rowIndex">
                <td
                  v-for="cell in row.cells"
                  :key="cell.col"
                  :colspan="cell.colSpan"
                  :rowspan="cell.rowSpan"
                  :role="widthOnly ? undefined : 'gridcell'"
                  :aria-readonly="widthOnly ? undefined : true"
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
[data-component='table-structure__body-cell'][data-selected='true'] {
  background: var(--td-brand-color-light);
  box-shadow: inset 0 0 0 1px var(--td-brand-color);
}
[data-component='table-structure__body-cell'] > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  min-height: 28px;
  overflow: hidden;
  white-space: pre-wrap;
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
