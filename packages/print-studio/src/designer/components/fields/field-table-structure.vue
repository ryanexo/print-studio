<script setup lang="ts">
import type { DropdownOption } from 'tdesign-vue-next'

import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TableProps } from '../../../elements/table/table-style'

import { PopupLayerDropdown } from '../../../components/popup-layer/popup-layer-dropdown'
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
import FieldTableCellStyle from './field-table/field-table-cell-style.vue'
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
const ROW_GUTTER_WIDTH = 52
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
const viewport = ref<HTMLElement>()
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
  cellStyle,
  headerCount,
  headerMap,
  headerRows,
  localRange,
  region,
  removeBodyRow,
  rowCount,
  styleCell,
} = grid
const {
  activeText,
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
  addRow: appendHeaderRow,
  commitText: commitHeaderText,
  removeRow: removeHeaderRow,
  setText: setHeaderText,
} = useTableHeaders({
  clearSelection: grid.clear,
  commit,
  getInput: () => buildSampleInput(store.document.data),
  getRowsBinding: () => props.bindings?.rows,
  onBlocked: showMergeProtected,
  table: tableProps,
  write: updateProps,
})
const {
  addColumn: insertColumn,
  columnDropPosition,
  dragColumnIndex: dragColumn,
  moveColumn: reorderColumn,
  onColumnDragEnd: endColumnDrag,
  onColumnDragLeave,
  onColumnDragOver,
  onColumnDragStart: startColumnDrag,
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
    return previewLayout.value.pixelsPerMm(width - gutterWidth.value)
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
const gutterWidth = computed(() => (props.widthOnly ? 0 : ROW_GUTTER_WIDTH))
const gridDimensions = computed(() => {
  return trans(
    bodyEditable.value
      ? 'designer.tableStructure.gridDimensions'
      : 'designer.tableStructure.gridColumnCount',
    { columns: tableProps.value.columns.length, rows: bodyRows.value.length },
  )
})
const headerActions = computed<DropdownOption[]>(() => {
  return [
    { content: trans('designer.tableStructure.addHeaderRow'), value: 'add' },
    {
      content: trans('designer.tableStructure.removeHeaderRow'),
      disabled: headerCount.value <= 1,
      theme: 'error',
      value: 'remove',
    },
  ]
})
const selectionLabel = computed(() => {
  const range = localRange.value
  if (!grid.selection.value) {
    return trans('designer.tableStructure.selectHint')
  }
  if (!range || !region.value) {
    return trans('designer.tableStructure.crossRegionSelection')
  }
  const start = dataCellAddress(range.row, range.col)
  const end = dataCellAddress(
    range.row + range.rowspan - 1,
    range.col + range.colspan - 1,
  )
  return trans('designer.tableStructure.selectionLabel', {
    area: trans(
      region.value === 'header'
        ? 'designer.tableStructure.headerArea'
        : 'designer.tableStructure.bodyArea',
    ),
    range: start === end ? start : `${start}–${end}`,
  })
})
const selectionHint = computed(() => {
  if (grid.selection.value && !region.value) {
    return trans('designer.tableStructure.crossRegionHint')
  }
  if (canSplit.value && !canMerge.value) {
    return trans('designer.tableStructure.splitReadyHint')
  }
  return trans('designer.tableStructure.dragSelectionHint')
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

/** 提交单元格编辑，等模型回流后再应用结构变更。 */
function changeStructure(apply: () => void): void {
  const pendingModelUpdate = resetEditing()
  commitHeaderText()
  if (pendingModelUpdate) {
    void nextTick(apply)
  } else {
    apply()
  }
}

function addColumn(): void {
  changeStructure(() => {
    if (!insertColumn()) {
      return
    }
    void nextTick(() => {
      selectedColumn.value = tableProps.value.columns.length - 1
      if (viewport.value) {
        viewport.value.scrollLeft = viewport.value.scrollWidth
      }
    })
  })
}

function removeColumn(index: number): void {
  changeStructure(() => {
    if (deleteColumn(index)) {
      selectedColumn.value = index
    }
  })
}

function moveColumn(from: number, to: number): void {
  changeStructure(() => {
    if (reorderColumn(from, to)) {
      selectedColumn.value = to
    }
  })
}

function columnActions(index: number): DropdownOption[] {
  return [
    {
      content: trans('designer.tableStructure.moveLeft'),
      disabled: index === 0,
      value: 'left',
    },
    {
      content: trans('designer.tableStructure.moveRight'),
      disabled: index === tableProps.value.columns.length - 1,
      value: 'right',
    },
    {
      content: trans('designer.fieldTable.deleteColumnTitle'),
      theme: 'error',
      value: 'remove',
    },
  ]
}

function runColumnAction(action: DropdownOption, index: number): void {
  switch (action.value) {
    case 'left':
      moveColumn(index, index - 1)
      break
    case 'remove':
      removeColumn(index)
      break
    case 'right':
      moveColumn(index, index + 1)
      break
  }
}

function commit(): void {
  emit('commit')
}

function setHeaderVisible(visible: boolean | undefined): void {
  if (visible === undefined) {
    return
  }
  changeStructure(() => {
    updateProps({ headerVisible: visible })
    commit()
  })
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

function addRow(area: 'body' | 'header'): void {
  changeStructure(() => {
    if (area === 'header') {
      appendHeaderRow()
    } else {
      addBodyRow()
    }
    void nextTick(() => {
      const lastRow =
        area === 'header' ? headerCount.value - 1 : rowCount.value - 1
      grid.select(lastRow, area === 'header' ? selectedColumnIndex.value : 0)
      scrollSelection()
    })
  })
}

function deleteBodyRow(index: number): void {
  changeStructure(() => {
    removeBodyRow(index)
    gridElement.value?.focus({ preventScroll: true })
  })
}

function runHeaderAction(action: DropdownOption, index: number): void {
  if (action.value === 'add') {
    addRow('header')
  } else if (action.value === 'remove') {
    changeStructure(() => {
      removeHeaderRow(index)
      gridElement.value?.focus({ preventScroll: true })
    })
  }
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
    <div data-component="table-structure__workspace">
      <form-block
        :title="
          trans(
            widthOnly
              ? 'designer.tableStructure.headerSection'
              : 'designer.tableStructure.gridSection',
          )
        "
      >
        <template #actions>
          <span v-if="!widthOnly" class="text-ink-dim font-normal tabular-nums">
            {{ gridDimensions }}
          </span>
        </template>
        <div class="flex min-w-0 flex-col gap-2">
          <div
            v-if="!widthOnly"
            class="flex flex-wrap items-center justify-between gap-2"
          >
            <designer-field
              :label="trans('elements.tableElement.showHeaderLabel')"
            >
              <field-boolean
                :model-value="tableProps.headerVisible !== false"
                @update:model-value="setHeaderVisible"
              />
            </designer-field>
            <p
              v-if="dynamic"
              class="text-ink-dim text-xs"
              data-test-part="table-grid-sample-hint"
            >
              {{ trans('designer.tableStructure.sampleHint') }}
            </p>
          </div>
          <div data-component="table-structure__frame">
            <div
              v-if="!widthOnly"
              class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2 py-1.5 bg-panel-2 border-b border-edge"
              :class="bem('table-structure__toolbar')"
            >
              <span
                data-test-part="table-structure__selection"
                class="min-w-0 flex-1 basis-32 truncate text-xs font-semibold text-accent"
                :title="selectionHint"
                aria-live="polite"
              >
                {{ selectionLabel }}
              </span>
              <div class="flex flex-wrap gap-1">
                <t-button
                  variant="text"
                  size="small"
                  :theme="canMerge ? 'primary' : 'default'"
                  :disabled="!canMerge"
                  :title="
                    canMerge
                      ? undefined
                      : trans('designer.tableStructure.mergeHint')
                  "
                  @click="changeStructure(grid.mergeSelection)"
                >
                  <template #icon>
                    <icon name="merge" class="h-3.5 w-3.5" />
                  </template>
                  {{ trans('designer.tableStructure.mergeSelection') }}
                </t-button>
                <t-button
                  variant="text"
                  size="small"
                  :theme="canSplit ? 'primary' : 'default'"
                  :disabled="!canSplit"
                  :title="
                    canSplit
                      ? undefined
                      : trans('designer.tableStructure.splitHint')
                  "
                  @click="changeStructure(grid.splitSelection)"
                >
                  <template #icon>
                    <icon name="split" class="h-3.5 w-3.5" />
                  </template>
                  {{ trans('designer.tableStructure.splitSelection') }}
                </t-button>
              </div>
            </div>
            <div class="flex min-w-0">
              <div
                ref="viewport"
                data-part="table-structure__viewport"
                data-test-part="table-structure__viewport"
                class="@container min-w-0 flex-1 overflow-auto"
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
                    '--table-preview-minimum-width': `${previewLayout.minimumWidth + gutterWidth}px`,
                    '--table-preview-gutter-width': `${gutterWidth}px`,
                    '--table-preview-minimum-column-width': `${MINIMUM_PREVIEW_COLUMN_WIDTH}px`,
                    '--table-preview-reserved-width': `${previewLayout.reservedWidth}px`,
                  }"
                >
                  <colgroup ref="previewColumns">
                    <col
                      v-if="!widthOnly"
                      data-component="table-structure__gutter-col"
                    />
                    <col
                      v-for="(ratio, index) in previewLayout.columnRatios"
                      :key="index"
                      :style="{ '--table-preview-column-ratio': ratio }"
                    />
                  </colgroup>
                  <thead>
                    <tr>
                      <th
                        v-if="!widthOnly"
                        data-component="table-structure__gutter"
                        aria-hidden="true"
                      >
                        #
                      </th>
                      <th
                        v-for="(column, index) in tableProps.columns"
                        :key="index"
                        data-component="table-structure__column"
                        class="relative"
                        :class="bem('table-structure__column')"
                        :data-dragging="dragColumn === index"
                        :data-drop="columnDropPosition(index)"
                        @dragover="onColumnDragOver($event, index)"
                        @dragleave="onColumnDragLeave($event, index)"
                        @drop="dropColumn(index, moveColumn)"
                      >
                        <div class="flex min-w-0 items-center">
                          <button
                            data-component="table-structure__column-button"
                            type="button"
                            class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-ink text-left bg-transparent border-0 wrap-anywhere"
                            :class="[
                              bem('table-structure__column-button'),
                              widthOnly ? 'cursor-pointer' : 'cursor-grab',
                            ]"
                            :data-table-column-button="index"
                            :draggable="!widthOnly"
                            :title="
                              !widthOnly
                                ? trans('designer.fieldTable.dragColumnTitle')
                                : undefined
                            "
                            :aria-pressed="selectedColumnIndex === index"
                            @click="selectColumn(index)"
                            @dragstart="!widthOnly && startColumnDrag(index)"
                            @dragend="endColumnDrag"
                          >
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
                          <popup-layer-dropdown
                            v-if="!widthOnly"
                            :options="columnActions(index)"
                            trigger="click"
                            @click="runColumnAction($event, index)"
                          >
                            <t-button
                              variant="text"
                              shape="square"
                              size="small"
                              :aria-label="
                                trans('designer.tableStructure.columnActions', {
                                  column: index + 1,
                                })
                              "
                            >
                              <icon name="dots" class="h-3.5 w-3.5" />
                            </t-button>
                          </popup-layer-dropdown>
                        </div>
                        <t-popup
                          v-if="index < tableProps.columns.length - 1"
                          v-bind="popupProps"
                          :visible="blockedColumn === index"
                          :content="
                            trans('designer.tableStructure.resizeLimit')
                          "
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
                            :title="
                              trans('designer.tableStructure.resizeColumn')
                            "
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
                        <th
                          v-if="!widthOnly"
                          data-component="table-structure__gutter"
                          scope="row"
                        >
                          <popup-layer-dropdown
                            :options="headerActions"
                            trigger="click"
                            @click="runHeaderAction($event, rowIndex)"
                          >
                            <t-button
                              variant="text"
                              size="small"
                              :aria-label="
                                trans('designer.tableStructure.headerActions', {
                                  row: rowIndex + 1,
                                })
                              "
                            >
                              <span
                                class="inline-flex items-center justify-center gap-0.5"
                              >
                                {{
                                  trans(
                                    'designer.tableStructure.headerRowMarker',
                                    { row: rowIndex + 1 },
                                  )
                                }}
                                <icon name="dots" class="h-3 w-3 shrink-0" />
                              </span>
                            </t-button>
                          </popup-layer-dropdown>
                        </th>
                        <template
                          v-for="(_, colIndex) in tableProps.columns"
                          :key="colIndex"
                        >
                          <th
                            v-if="
                              !headerMap.covered.has(`${rowIndex}:${colIndex}`)
                            "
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
                              @click.shift="
                                selectHeader(rowIndex, colIndex, true)
                              "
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
                                    setHeaderText(
                                      rowIndex,
                                      colIndex,
                                      value ?? '',
                                    )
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
                      <th data-component="table-structure__gutter" scope="row">
                        <span
                          class="inline-flex items-center justify-center gap-0.5"
                        >
                          {{ rowIndex + 1 }}
                          <t-button
                            data-component="table-structure__delete-row"
                            variant="text"
                            shape="square"
                            size="small"
                            theme="danger"
                            :aria-label="
                              trans('designer.tableStructure.removeBodyRowAt', {
                                row: rowIndex + 1,
                              })
                            "
                            :title="
                              trans('designer.tableStructure.removeBodyRowAt', {
                                row: rowIndex + 1,
                              })
                            "
                            @click="deleteBodyRow(rowIndex)"
                          >
                            <icon name="trash" class="h-3 w-3" />
                          </t-button>
                        </span>
                      </th>
                      <template
                        v-for="(_, colIndex) in tableProps.columns"
                        :key="colIndex"
                      >
                        <td
                          v-if="!bodyMap.covered.has(`${rowIndex}:${colIndex}`)"
                          data-component="table-structure__body-cell"
                          class="cursor-cell wrap-anywhere text-xs"
                          :class="bem('table-structure__body-cell')"
                          :colspan="
                            grid.span('body', rowIndex, colIndex)?.colspan
                          "
                          :rowspan="
                            grid.span('body', rowIndex, colIndex)?.rowspan
                          "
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
                            beginSelection(
                              $event,
                              headerCount + rowIndex,
                              colIndex,
                            )
                          "
                          @click="
                            selectBodyCell(
                              $event,
                              headerCount + rowIndex,
                              colIndex,
                            )
                          "
                          @dblclick="
                            editBodyCell(headerCount + rowIndex, colIndex)
                          "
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
                              :aria-label="
                                trans('designer.fieldTable.cellContent')
                              "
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
                        :colspan="tableProps.columns.length + 1"
                        class="text-center text-ink-dim text-xs"
                      >
                        {{ trans('designer.tableStructure.emptyBodyHint') }}
                      </td>
                    </tr>
                  </tbody>
                  <tbody v-else data-test-part="table-grid-samples">
                    <tr v-for="(row, rowIndex) in previewRows" :key="rowIndex">
                      <th
                        v-if="!widthOnly"
                        data-component="table-structure__gutter"
                        scope="row"
                      >
                        {{ rowIndex + 1 }}
                      </th>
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
              <button
                v-if="!widthOnly"
                type="button"
                data-component="table-structure__add-column"
                class="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 border-l border-edge bg-panel-2 px-1.5 text-xs text-accent hover:bg-panel"
                @click="addColumn"
              >
                <icon name="plus" class="h-3.5 w-3.5" />
                <span>{{ trans('designer.tableStructure.addColumn') }}</span>
              </button>
            </div>
            <button
              v-if="bodyEditable"
              type="button"
              class="flex w-full cursor-pointer items-center justify-center gap-1 border-t border-edge bg-panel-2 py-1.5 text-xs text-accent hover:bg-panel disabled:cursor-not-allowed"
              :disabled="!tableProps.columns.length"
              @click="addRow('body')"
            >
              <icon name="plus" class="h-3.5 w-3.5" />
              {{ trans('designer.tableStructure.addBodyRow') }}
            </button>
          </div>
        </div>
      </form-block>
      <field-table-cell-style
        v-if="styleCell && tableProps.columns[styleCell.col]"
        :key="dataCellAddress(styleCell.row, styleCell.col)"
        :address="dataCellAddress(styleCell.row, styleCell.col)"
        :cell="styleCell"
        :column="tableProps.columns[styleCell.col]"
        :override="cellStyle"
        :table-props="tableProps"
        @update:override="grid.setCellStyle"
      />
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
          />
        </div>
      </form-block>
    </div>
  </div>
</template>

<style scoped>
[data-component='table-structure__workspace'] {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

[data-part='table-structure__viewport'] {
  max-height: 420px;
  overflow: auto;
}

[data-component='table-structure__table'] {
  --table-preview-border-width: 1px;
  --table-preview-columns-width: calc(
    var(--table-preview-width) - var(--table-preview-border-width) -
      var(--table-preview-gutter-width)
  );
  --table-preview-width: max(100cqi, var(--table-preview-minimum-width));
  width: var(--table-preview-width);
  border-style: hidden;
}

[data-component='table-structure__table']
  col:not([data-component='table-structure__gutter-col']) {
  width: calc(
    var(--table-preview-minimum-column-width) +
      (
        var(--table-preview-columns-width) - var(--table-preview-reserved-width)
      ) *
      var(--table-preview-column-ratio)
  );
}

[data-component='table-structure__frame'] {
  overflow: hidden;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
}

[data-component='table-structure__gutter-col'] {
  width: var(--table-preview-gutter-width);
}

[data-component='table-structure__table']
  [data-component='table-structure__gutter'] {
  padding: 0;
  background: var(--color-panel-2);
  color: var(--color-ink-dim);
  text-align: center;
  font-size: 11px;
  white-space: nowrap;
}

[data-component='table-structure__add-column'] > span {
  writing-mode: vertical-rl;
}

@media (hover: hover) and (pointer: fine) {
  [data-component='table-structure__delete-row'] {
    opacity: 0;
    pointer-events: none;
  }

  tr:hover [data-component='table-structure__delete-row'],
  [data-component='table-structure__delete-row']:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }
}

[data-component='table-structure__header'][data-selected='true'],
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

[data-component='table-structure__column'][data-dragging='true'] {
  opacity: 0.5;
}

[data-component='table-structure__column'][data-drop]::after {
  position: absolute;
  z-index: 2;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--td-brand-color);
  content: '';
  pointer-events: none;
}

[data-component='table-structure__column'][data-drop='before']::after {
  left: 0;
}

[data-component='table-structure__column'][data-drop='after']::after {
  right: 0;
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
