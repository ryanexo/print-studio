<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableCellMerge, TableProps } from '@/elements/shared/table-style'

import { BaseDialog } from '@/components/base-dialog'
import {
  createDataContext,
  guessColumnBind,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import { startPointerDrag } from '@/core/pointer-drag'
import { useEditorContext } from '@/designer/context/editor-context'
import FormBlock from '@/designer/ui/form-block.vue'
import Icon from '@/designer/ui/icon.vue'
import {
  buildTableLayout,
  computeMergeMap,
  resolveColumnWidthsMm,
} from '@/elements/shared/table-layout'
import {
  changeTableHeaderMode,
  reindexTableColumns,
  resizeTableColumnPair,
  tableHeaderRows,
  tableHeaderSelection,
} from '@/elements/shared/table-structure'
import { normalizeTableProps } from '@/elements/shared/table-style'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTableMergeRules from './field-table-merge-rules.vue'
import FieldTable from './field-table.vue'

const props = defineProps<{
  bindings?: Record<string, string>
  node?: ElementNode
}>()
const model = defineModel<Record<string, unknown>>({ required: true })
const emit = defineEmits<{ commit: [] }>()
const store = useEditorContext().store()
const headerModeGroup = useId()
const selectedColumn = ref(0)
const advancedColumn = ref(false)
const confirmSingle = ref(false)
const headerEdited = ref(false)
const selectionStart = ref<null | { col: number; row: number }>(null)
const selectionEnd = ref<null | { col: number; row: number }>(null)
const dragColumn = ref<null | number>(null)
let stopDrag: (() => void) | undefined
const tableProps = computed(function () {
  return normalizeTableProps(model.value) as unknown as TableProps
})
const isCustom = computed(function () {
  return Boolean(tableProps.value.headerRows?.length)
})
const headerRows = computed(function () {
  return tableHeaderRows(tableProps.value)
})
const headerMap = computed(function () {
  return computeMergeMap(
    tableProps.value.columns.map(function (column) {
      return { ...column, mergeSame: false }
    }),
    headerRows.value,
    tableProps.value.headerMerges,
  )
})
const modeOptions = computed(function () {
  return [
    { label: trans('designer.tableStructure.singleHeader'), value: 'single' },
    { label: trans('designer.tableStructure.customHeader'), value: 'custom' },
  ]
})
const columnWidths = computed(function () {
  return resolveColumnWidthsMm(tableProps.value, props.node?.width ?? 120)
})
const totalColumnWidth = computed(function () {
  return (
    columnWidths.value.reduce(function (total, width) {
      return total + width
    }, 0) || 1
  )
})
const minimumTableWidth = computed(function () {
  return Math.max(
    280,
    ...columnWidths.value.map(function (width) {
      return (80 * totalColumnWidth.value) / width
    }),
  )
})
const previewRows = computed(function () {
  let resolved = tableProps.value
  if (props.node && props.bindings?.rows) {
    const warnings = new WarningCollector()
    const context = createDataContext(buildSampleInput(store.document.data))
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
const selectedColumnIndex = computed(function () {
  return Math.min(
    selectedColumn.value,
    Math.max(0, tableProps.value.columns.length - 1),
  )
})
const headerSelection = computed(function () {
  if (
    !selectionStart.value ||
    !selectionEnd.value ||
    selectionEnd.value.row >= headerRows.value.length ||
    selectionEnd.value.col >= tableProps.value.columns.length
  ) {
    return null
  }
  return tableHeaderSelection(
    selectionStart.value,
    selectionEnd.value,
    tableProps.value.headerMerges ?? [],
  )
})
const canMergeSelection = computed(function () {
  const selection = headerSelection.value
  if (!selection || (selection.colspan === 1 && selection.rowspan === 1)) {
    return false
  }
  return !(tableProps.value.headerMerges ?? []).some(function (merge) {
    return (
      merge.col === selection.col &&
      merge.row === selection.row &&
      merge.colspan === selection.colspan &&
      merge.rowspan === selection.rowspan
    )
  })
})
const canSplitSelection = computed(function () {
  return (tableProps.value.headerMerges ?? []).some(isMergeSelected)
})

function updateProps(patch: Record<string, unknown>): void {
  model.value = { ...model.value, ...patch }
  emit('commit')
}

function changeMode(value: unknown): void {
  const custom = value === 'custom'
  if (custom === isCustom.value) {
    return
  }
  if (!custom) {
    confirmSingle.value = true
    return
  }
  updateProps(changeTableHeaderMode(tableProps.value, true))
  clearHeaderSelection()
}

function confirmSingleHeader(): void {
  updateProps(changeTableHeaderMode(tableProps.value, false))
  confirmSingle.value = false
  clearHeaderSelection()
}

function setHeaderText(row: number, col: number, value: unknown): void {
  if ((headerRows.value[row]?.[col] ?? '') === String(value)) {
    return
  }
  headerEdited.value = true
  if (isCustom.value) {
    const rows = headerRows.value.map(function (entry) {
      return [...entry]
    })
    rows[row][col] = String(value)
    model.value = { ...model.value, headerRows: rows }
    return
  }
  const columns = tableProps.value.columns.map(function (column, index) {
    if (index === col) {
      let bind = column.bind
      if (!bind && props.bindings?.rows) {
        const context = createDataContext(buildSampleInput(store.document.data))
        const collection = resolvePath(context, props.bindings.rows)
        if (Array.isArray(collection) && collection.length > 0) {
          bind = guessColumnBind(column.title, collection[0]) || undefined
        }
      }
      return { ...column, bind, title: String(value) }
    }
    return column
  })
  model.value = { ...model.value, columns }
}

function commit(): void {
  emit('commit')
}

function commitHeaderText(): void {
  if (!headerEdited.value) {
    return
  }
  headerEdited.value = false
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

function clearHeaderSelection(): void {
  selectionStart.value = null
  selectionEnd.value = null
}

function selectHeader(row: number, col: number, extend = false): void {
  selectedColumn.value = col
  if (!extend || !selectionStart.value) {
    selectionStart.value = { col, row }
  }
  selectionEnd.value = { col, row }
}

function focusHeader(row: number, col: number): void {
  if (!isHeaderSelected(row, col)) {
    selectHeader(row, col)
  }
}

function beginHeaderSelection(
  event: PointerEvent,
  row: number,
  col: number,
): void {
  if (event.button !== 0) {
    return
  }
  stopDrag?.()
  selectHeader(row, col, event.shiftKey)
  const target = event.currentTarget as HTMLElement
  stopDrag = startPointerDrag({
    onMove(session) {
      const element = document.elementFromPoint(
        session.lastPoint.x,
        session.lastPoint.y,
      )
      const cell = element?.closest<HTMLElement>('[data-header-row]')
      if (!cell || !target.closest('table')?.contains(cell)) {
        return
      }
      selectHeader(
        Number(cell.dataset.headerRow),
        Number(cell.dataset.headerCol),
        true,
      )
    },
    pointerId: event.pointerId,
    startPoint: { x: event.clientX, y: event.clientY },
    tag: 'table-header-selection',
    target,
    threshold: 4,
  })
}

function isHeaderSelected(row: number, col: number): boolean {
  const selection = headerSelection.value
  return (
    selection !== null &&
    row >= selection.row &&
    row < selection.row + selection.rowspan &&
    col >= selection.col &&
    col < selection.col + selection.colspan
  )
}

function isMergeSelected(merge: TableCellMerge): boolean {
  return isHeaderSelected(merge.row, merge.col)
}

function mergeSelection(): void {
  if (!isCustom.value || !headerSelection.value || !canMergeSelection.value) {
    return
  }
  updateProps({
    headerMerges: [
      ...(tableProps.value.headerMerges ?? []).filter(function (merge) {
        return !isMergeSelected(merge)
      }),
      { ...headerSelection.value },
    ],
  })
}

function splitSelection(): void {
  updateProps({
    headerMerges: (tableProps.value.headerMerges ?? []).filter(
      function (merge) {
        return !isMergeSelected(merge)
      },
    ),
  })
}

function addHeaderRow(): void {
  updateProps({
    headerRows: [
      ...headerRows.value,
      tableProps.value.columns.map(function () {
        return ''
      }),
    ],
  })
}

function removeHeaderRow(): void {
  const rowIndex = headerSelection.value?.row
  if (rowIndex === undefined || headerRows.value.length <= 1) {
    return
  }
  const merges = tableProps.value.headerMerges ?? []
  if (
    merges.some(function (merge) {
      return rowIndex >= merge.row && rowIndex < merge.row + merge.rowspan
    })
  ) {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
    return
  }
  updateProps({
    headerMerges: merges.map(function (merge) {
      if (merge.row > rowIndex) {
        return { ...merge, row: merge.row - 1 }
      }
      return merge
    }),
    headerRows: headerRows.value.filter(function (_, index) {
      return index !== rowIndex
    }),
  })
  clearHeaderSelection()
}

function applyColumnOrder(order: number[], inserted = false): boolean {
  const result = reindexTableColumns(tableProps.value, order, {
    align: 'left',
    title: trans('designer.fieldTable.defaultColumnTitle', {
      columnNumber: order.length,
    }),
    width: 1,
  })
  if (!result) {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
    return false
  }
  updateProps({ ...result })
  clearHeaderSelection()
  if (inserted) {
    selectedColumn.value = order.length - 1
  }
  return true
}

function addColumn(): void {
  applyColumnOrder(
    [
      ...tableProps.value.columns.map(function (_, index) {
        return index
      }),
      -1,
    ],
    true,
  )
}

function removeColumn(): void {
  const index = selectedColumnIndex.value
  applyColumnOrder(
    tableProps.value.columns
      .map(function (_, colIndex) {
        return colIndex
      })
      .filter(function (colIndex) {
        return colIndex !== index
      }),
  )
}

function moveColumn(from: number, to: number): void {
  const order = tableProps.value.columns.map(function (_, index) {
    return index
  })
  if (from === to || to < 0 || to >= order.length) {
    return
  }
  const [moved] = order.splice(from, 1)
  order.splice(to, 0, moved)
  if (applyColumnOrder(order)) {
    selectedColumn.value = to
  }
}

function dropColumn(index: number): void {
  if (dragColumn.value !== null) {
    moveColumn(dragColumn.value, index)
  }
  dragColumn.value = null
}

function resizeColumn(event: PointerEvent, index: number): void {
  if (event.button !== 0) {
    return
  }
  event.preventDefault()
  stopDrag?.()
  selectedColumn.value = index
  const target = event.currentTarget as HTMLElement
  const table = target.closest('table')
  const renderedWidth = table?.getBoundingClientRect().width ?? 0
  const widths = [...columnWidths.value]
  const widthMm = widths.reduce(function (sum, width) {
    return sum + width
  }, 0)
  const columns = tableProps.value.columns
  if (renderedWidth <= 0) {
    return
  }
  stopDrag = startPointerDrag({
    onEnd(_, moved) {
      if (moved) {
        emit('commit')
      }
    },
    onMove(session) {
      const deltaMm =
        ((session.lastPoint.x - session.startPoint.x) * widthMm) / renderedWidth
      model.value = {
        ...model.value,
        columns: resizeTableColumnPair(columns, widths, index, deltaMm),
      }
    },
    pointerId: event.pointerId,
    startPoint: { x: event.clientX, y: event.clientY },
    tag: 'table-column-resize',
    target,
    threshold: 2,
  })
}

onBeforeUnmount(function () {
  stopDrag?.()
})
</script>

<template>
  <div class="table-structure">
    <form-block :title="trans('designer.tableStructure.headerSection')">
      <div class="table-structure__section-content">
        <div class="table-structure__options">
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
        <div class="table-structure__toolbar">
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
              {{ trans('designer.tableStructure.addHeaderRow') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!headerSelection || headerRows.length <= 1"
              @click="removeHeaderRow"
            >
              {{ trans('designer.tableStructure.removeHeaderRow') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!canMergeSelection"
              @click="mergeSelection"
            >
              {{ trans('designer.tableStructure.mergeSelection') }}
            </t-button>
            <t-button
              variant="outline"
              size="small"
              :disabled="!canSplitSelection"
              @click="splitSelection"
            >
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
                  @drop.prevent="dropColumn(index)"
                >
                  <button
                    type="button"
                    class="table-structure__column-button"
                    draggable="true"
                    :aria-pressed="selectedColumnIndex === index"
                    @click="selectColumn(index)"
                    @dragstart="dragColumn = index"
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
                        beginHeaderSelection($event, rowIndex, colIndex)
                      "
                    >
                      <input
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
          embedded
          :expanded="advancedColumn"
          @update:props-object="model = $event"
          @commit="commit"
        />
      </div>
    </form-block>
    <field-table-merge-rules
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
