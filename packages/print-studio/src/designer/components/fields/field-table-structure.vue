<script setup lang="ts">
import type { DropdownOption } from 'tdesign-vue-next'
import type { CSSProperties } from 'vue'

import { computed, h, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TableRowArea } from '../../../elements/table/table-structure'
import type {
  TableMediaDisplay,
  TableProps,
} from '../../../elements/table/table-style'

import { PopupLayerDropdown } from '../../../components/popup-layer/popup-layer-dropdown'
import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import { textWrapCss } from '../../../core/render/text-wrap'
import { ptToPx, PX_PER_MM } from '../../../core/units'
import { resolveTableCellAppearance } from '../../../elements/table/table-cell-style'
import { resolveColumnWidthsMm } from '../../../elements/table/table-layout'
import {
  reindexTableRows,
  removeTableRow,
} from '../../../elements/table/table-structure'
import {
  asTableProps,
  isVisibleColor,
} from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import { useWorkspacePages } from '../dialogs/workspace-pages'
import DesignerField from '../forms/designer-field.vue'
import SliderField from '../forms/slider-field.vue'
import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTable from './field-table.vue'
import FieldTableCellStyle from './field-table/field-table-cell-style.vue'
import FieldTableColumnDisplay from './field-table/field-table-column-display.vue'
import { mediaPageTitle } from './field-table/media-sections'
import {
  buildTablePreviewRows,
  resolveTablePreviewLayout,
  resolveTableResizeBands,
} from './table-preview-layout'
import { useTableAxisDrag } from './use-table-axis-drag'
import { useTableColumnResize } from './use-table-column-resize'
import { useTableColumns } from './use-table-columns'
import { useTableGrid } from './use-table-grid'
import { dataCellAddress, useTableGridEditor } from './use-table-grid-editor'
import { useTableHeaders } from './use-table-headers'

const bem = useClassPrefix()
const ROW_GUTTER_WIDTH = 52
const RESIZE_HANDLE_WIDTH = 14
const props = defineProps<{
  bindings?: Record<string, string>
  hideHeaderSwitch?: boolean
  node?: ElementNode
  quickRatio?: boolean
  widthOnly?: boolean
  workspaceField?: string
}>()
const model = defineModel<Record<string, unknown>>({ required: true })
const emit = defineEmits<{ commit: [] }>()
const ctx = useEditorContext()
const store = ctx.store()
const pages = useWorkspacePages()
const selectedColumn = ref(
  pages?.selection.value?.fieldKey === props.workspaceField
    ? Number(pages?.selection.value?.path[0] ?? 0)
    : 0,
)
const previewColumns = ref<HTMLTableColElement>()
const gridElement = ref<HTMLTableElement>()
const viewport = ref<HTMLElement>()
const previewReferenceWidth = ref<number>()
const tableProps = computed(() => {
  return asTableProps(model.value)
})
const dynamic = computed(() => Boolean(props.bindings?.rows))
const bodyEditable = computed(() => !props.widthOnly && !dynamic.value)
const columnWidths = computed(() => {
  return resolveColumnWidthsMm(tableProps.value, props.node?.width ?? 120)
})
const quickRatio = computed(() => {
  const columns = tableProps.value.columns
  if (
    !props.quickRatio ||
    columns.length !== 2 ||
    columns.some(
      (column) =>
        column.widthMode !== 'weight' ||
        column.minWidthMm !== undefined ||
        column.maxWidthMm !== undefined,
    )
  ) {
    return undefined
  }
  const [first, second] = columns
  return Math.round((first.width / (first.width + second.width)) * 100)
})
const previewLayout = computed(() => {
  return resolveTablePreviewLayout(
    columnWidths.value,
    previewReferenceWidth.value,
  )
})
const resizeHandleBands = computed(() => {
  const { columnRatios, minimumWidth, widthScale } = previewLayout.value
  return resolveTableResizeBands(
    columnRatios.map((ratio) => ratio * minimumWidth * widthScale),
    RESIZE_HANDLE_WIDTH,
    !props.widthOnly,
  )
})
const previewTable = computed(() => {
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
    resolved = asTableProps(node.props)
  }
  return resolved
})
const previewRows = computed(() => {
  return bodyEditable.value
    ? []
    : buildTablePreviewRows(
        previewTable.value,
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
  bodyMap,
  bodyRows,
  canMerge,
  canSplit,
  hasCellStyleOverride,
  headerCount,
  headerMap,
  headerRows,
  localRange,
  region,
  selectionAppearance,
  styleCells,
} = grid
const {
  activeText,
  beginSelection,
  bodyCell,
  commitText,
  editBodyCell,
  editorShortcuts,
  inlineEditing,
  pasteCells,
  resetEditing,
  scrollSelection,
  selectBodyCell,
  setInlineEditor,
} = useTableGridEditor({
  appendBodyRow: (col) => insertRow('body', undefined, col),
  bodyEditable,
  grid,
  rejectPaste: () =>
    store.ui.toast(trans('designer.tableStructure.pasteBounds')),
  table: gridElement,
})
const { commitText: commitHeaderText, setText: setHeaderText } =
  useTableHeaders({
    commit,
    getInput: () => buildSampleInput(store.document.data),
    getRowsBinding: () => props.bindings?.rows,
    table: tableProps,
    write: updateProps,
  })
const {
  addColumn: insertColumn,
  moveColumn: reorderColumn,
  removeColumn: deleteColumn,
} = useTableColumns({
  getElementWidthMm: () => props.node?.width,
  getProps: () => tableProps.value,
  onBlocked: showMergeProtected,
  write(value) {
    updateProps({ ...value })
    grid.clear()
    commit()
  },
})
const columnDrag = useTableAxisDrag(moveColumn)
const rowDrag = useTableAxisDrag((from, to) => moveRow('body', from, to))
const { source: dragColumn } = columnDrag
const { source: dragRow } = rowDrag
const { blockedColumn, resizeColumn } = useTableColumnResize({
  commit,
  getPixelsPerMm() {
    const width = previewColumns.value?.getBoundingClientRect().width ?? 0
    return previewLayout.value.pixelsPerMm(width - gutterWidth.value)
  },
  onColumnSelect: setSelectedColumn,
  previewReferenceWidth,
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
const styleAddress = computed(() => {
  const range = localRange.value
  if (!range) {
    return ''
  }
  const start = dataCellAddress(range.row, range.col)
  if (styleCells.value.length === 1) {
    return start
  }
  const end = dataCellAddress(
    range.row + range.rowspan - 1,
    range.col + range.colspan - 1,
  )
  return `${start}–${end}`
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

/** 将数据单元格的生效样式映射到网格，行高仍由内容和编辑框所需空间决定。 */
function bodyCellStyle(row: number, col: number): CSSProperties {
  const style = grid.cellAppearance(row, col)
  return {
    ...cellColors(style),
    ...textWrapCss(tableProps.value.wrapMode, style.wrap),
    fontFamily: `"${style.fontFamily}", sans-serif`,
    fontSize: `${ptToPx(style.fontSize)}px`,
    fontWeight: style.bold ? 700 : 400,
    padding: `${style.paddingMm * PX_PER_MM}px`,
    textAlign: style.align,
    verticalAlign: style.vAlign,
  }
}

/** 内容单元格使用纸张底色，外围操作控件独立跟随主题。 */
function cellColors(style: {
  background: string
  color: string
}): CSSProperties {
  return {
    '--table-preview-cell-background': isVisibleColor(style.background)
      ? style.background
      : undefined,
    color: style.color,
  }
}

function updateProps(patch: Record<string, unknown>): void {
  if (props.widthOnly) {
    const columns = patch.columns as TableProps['columns'] | undefined
    if (columns) {
      model.value = {
        ...model.value,
        columns: tableProps.value.columns.map((column, index) => {
          const resized = columns[index]
          if (!resized) {
            return column
          }
          return {
            ...column,
            width: resized.width,
            widthMode: resized.widthMode,
          }
        }),
      }
    }
    return
  }
  model.value = { ...model.value, ...patch }
}

/** 修改整列显示方式，不改行值、选区与合并模型。 */
function setDisplay(index: number, display?: TableMediaDisplay): void {
  changeStructure(() => {
    updateProps({
      columns: tableProps.value.columns.map((column, i) =>
        i === index ? { ...column, display } : column,
      ),
    })
    commit()
  })
}

function openColumnPage(
  kind: 'column' | 'media',
  index = selectedColumnIndex.value,
  field?: string,
): void {
  if (!pages || props.widthOnly) {
    return
  }
  // 列没有持久 ID：历史恢复改变其他列的位置时退出详情，避免沿用失效索引。
  const siblings = () =>
    JSON.stringify(
      tableProps.value.columns.map((column, i) =>
        i === index ? null : [column.title, column.bind, column.rowNumber],
      ),
    )
  const originalSiblings = siblings()
  const count = tableProps.value.columns.length
  const read = () => tableProps.value.columns[index]
  const displayType = read()?.display?.type
  if (!read() || (kind === 'media' && !displayType)) {
    return
  }
  const originIsGrid = !pages.frames.value.length
  const name = () => read()?.title || columnLabel(index)
  changeStructure(() => {
    pages.open({
      key: `${kind}:${index}`,
      label: () => {
        const display = read()?.display
        if (kind === 'column' || !display) {
          return name()
        }
        return originIsGrid
          ? `${name()} · ${mediaPageTitle(ctx.elements, display)}`
          : mediaPageTitle(ctx.elements, display)
      },
      render: () =>
        kind === 'column'
          ? h(FieldTable, {
              bindings: props.bindings,
              columnIndex: index,
              detailPage: true,
              embedded: true,
              onCommit: commit,
              onOpenMedia: () => openColumnPage('media', index),
              'onUpdate:propsObject': updateProps,
              propsObject: model.value,
              tableMode: 'columns',
            })
          : h(FieldTableColumnDisplay, {
              display: read()?.display,
              onChange: (display) => setDisplay(index, display),
              view: 'detail',
            }),
      returnFocus: originIsGrid
        ? () => gridElement.value?.focus({ preventScroll: true })
        : undefined,
      valid: () =>
        tableProps.value.columns.length === count &&
        !!read() &&
        siblings() === originalSiblings &&
        (kind === 'column' ||
          (!read().rowNumber && read().display?.type === displayType)),
    })
    if (field) {
      void nextTick(() => {
        const editor = gridElement.value
          ?.closest('[data-component="settings-workspace"]')
          ?.querySelector<HTMLElement>(
            `[data-component="settings-subpage"] [data-media-field="${CSS.escape(field)}"]`,
          )
        const disclosure = editor?.closest('details')
        if (disclosure) {
          disclosure.open = true
        }
        editor?.scrollIntoView({ block: 'nearest' })
        editor
          ?.querySelector<HTMLElement>('input,button,select')
          ?.focus({ preventScroll: true })
      })
    }
  })
}

function showMergeProtected(): void {
  store.ui.toast(trans('designer.tableStructure.mergeProtected'))
}

/** 区分拖动列间分隔线与拖动表格右边缘。 */
function resizeColumnLabel(index: number): string {
  return trans(
    index === tableProps.value.columns.length - 1
      ? 'designer.tableStructure.resizeLastColumn'
      : 'designer.tableStructure.resizeColumn',
  )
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
  insertColumnAt(tableProps.value.columns.length)
}

/** 插入列并让新列进入选区和网格视口。 */
function insertColumnAt(index: number): void {
  changeStructure(() => {
    if (!insertColumn(index)) {
      return
    }
    setSelectedColumn(index)
    void revealColumn(index)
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
      content: trans('designer.tableStructure.insertLeft'),
      value: 'insertLeft',
    },
    {
      content: trans('designer.tableStructure.insertRight'),
      value: 'insertRight',
    },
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
    case 'insertLeft':
      insertColumnAt(index)
      break
    case 'insertRight':
      insertColumnAt(index + 1)
      break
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

function changeQuickRatio(percent: number): void {
  updateProps({
    columns: tableProps.value.columns.map((column, index) => {
      return { ...column, width: index === 0 ? percent : 100 - percent }
    }),
  })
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

/** 循环切换列设置，并只滚动网格的横向视口。 */
async function stepColumn(direction: -1 | 1): Promise<void> {
  const count = tableProps.value.columns.length
  if (count < 2) {
    return
  }
  const index = (selectedColumnIndex.value + direction + count) % count
  selectColumn(index)
  await revealColumn(index)
}

/** 将列移入网格的横向可见范围，可选择把键盘焦点移到列标题。 */
async function revealColumn(index: number, focus = false): Promise<void> {
  await nextTick()
  const port = viewport.value
  if (!port) {
    return
  }
  const button = port.querySelector<HTMLElement>(
    `[data-table-column-button="${index}"]`,
  )
  if (focus) {
    button?.focus({ preventScroll: true })
  }
  if (index === 0) {
    port.scrollLeft = 0
    return
  }
  const column = button?.closest('th')
  if (!column) {
    return
  }
  const bounds = column.getBoundingClientRect()
  const left = port.getBoundingClientRect().left + port.clientLeft
  const right = left + port.clientWidth
  if (bounds.left < left) {
    port.scrollLeft += bounds.left - left
  } else if (bounds.right > right) {
    port.scrollLeft += Math.min(bounds.right - right, bounds.left - left)
  }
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

function rowsIn(area: TableRowArea): string[][] {
  return area === 'header' ? headerRows.value : bodyRows.value
}

function updateRowOrder(
  area: TableRowArea,
  editOrder: (order: number[]) => number | undefined,
  bodyColumn = 0,
): void {
  changeStructure(() => {
    const order = rowsIn(area).map((_, index) => index)
    const target = editOrder(order)
    if (target === undefined) {
      return
    }
    const patch = reindexTableRows(tableProps.value, area, order)
    if (!patch) {
      showMergeProtected()
      return
    }
    updateProps(patch)
    grid.clear()
    commit()
    void nextTick(() => {
      grid.select(
        area === 'header' ? target : headerCount.value + target,
        area === 'header' ? selectedColumnIndex.value : bodyColumn,
      )
      scrollSelection()
      gridElement.value?.focus({ preventScroll: true })
    })
  })
}

function insertRow(area: TableRowArea, index?: number, col = 0): void {
  updateRowOrder(
    area,
    (order) => {
      const target = index ?? order.length
      order.splice(target, 0, -1)
      return target
    },
    col,
  )
}

function moveRow(area: TableRowArea, from: number, to: number): void {
  updateRowOrder(area, (order) => {
    if (from === to || !order.includes(from) || !order.includes(to)) {
      return undefined
    }
    order.splice(from, 1)
    order.splice(to, 0, from)
    return to
  })
}

function removeRow(area: TableRowArea, row: number): void {
  changeStructure(() => {
    const patch = removeTableRow(tableProps.value, area, row)
    if (!patch) {
      showMergeProtected()
      return
    }
    updateProps(patch)
    grid.clear()
    commit()
    gridElement.value?.focus({ preventScroll: true })
  })
}

function rowActions(area: TableRowArea, index: number): DropdownOption[] {
  const count = rowsIn(area).length
  return [
    {
      content: trans('designer.tableStructure.insertRowAbove'),
      value: 'above',
    },
    {
      content: trans('designer.tableStructure.insertRowBelow'),
      value: 'below',
    },
    {
      content: trans('designer.tableStructure.moveRowUp'),
      disabled: index === 0,
      value: 'up',
    },
    {
      content: trans('designer.tableStructure.moveRowDown'),
      disabled: index === count - 1,
      value: 'down',
    },
    {
      content: trans(
        area === 'header'
          ? 'designer.tableStructure.removeHeaderRow'
          : 'designer.tableStructure.removeBodyRow',
      ),
      disabled: area === 'header' && count <= 1,
      theme: 'error',
      value: 'remove',
    },
  ]
}

function runRowAction(
  action: DropdownOption,
  area: TableRowArea,
  index: number,
): void {
  switch (action.value) {
    case 'above':
      insertRow(area, index)
      break
    case 'below':
      insertRow(area, index + 1)
      break
    case 'down':
      moveRow(area, index, index + 1)
      break
    case 'remove':
      removeRow(area, index)
      break
    case 'up':
      moveRow(area, index, index - 1)
      break
  }
}

watch([() => tableProps.value.columns.length, () => props.node?.width], () => {
  previewReferenceWidth.value = undefined
})

watch(
  () => pages?.destination.value,
  (target) => {
    if (
      !pages ||
      props.widthOnly ||
      !target ||
      target.fieldKey !== props.workspaceField
    ) {
      return
    }
    const [kind, column, field] = target.path
    const index = Number(column)
    if (!tableProps.value.columns[index]) {
      return
    }
    if (kind === 'select') {
      pages.destination.value = undefined
      selectColumn(index)
      void revealColumn(index, true)
    } else if (kind === 'column' || kind === 'media') {
      pages.destination.value = undefined
      selectedColumn.value = index
      openColumnPage(kind, index, field)
    }
  },
  { flush: 'post', immediate: true },
)

useRestoredUiState('column', (column) => {
  if (column !== undefined) {
    selectedColumn.value = column
  }
})

watch(
  selectedColumnIndex,
  (index) => {
    if (pages && props.workspaceField && !props.widthOnly) {
      pages.selection.value = {
        fieldKey: props.workspaceField,
        path: [String(index)],
      }
    }
  },
  { immediate: true },
)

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
      <component
        :is="widthOnly ? FormBlock : 'div'"
        data-part="table-structure__editor"
        :title="
          widthOnly ? trans('designer.tableStructure.headerSection') : undefined
        "
      >
        <div class="flex min-w-0 flex-col gap-2">
          <div
            v-if="!widthOnly && (!hideHeaderSwitch || dynamic)"
            class="flex flex-wrap items-center justify-between gap-2"
          >
            <designer-field
              v-if="!hideHeaderSwitch"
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
          <designer-field
            v-if="quickRatio !== undefined"
            :label="trans('designer.tableWorkspace.firstColumnRatio')"
            stacked
          >
            <slider-field
              data-part="settings-workspace__range"
              class="min-h-(--td-comp-size-m) max-w-(--designer-control-width-text) [--slider-field-value-width:10ch]"
              :label="trans('designer.tableWorkspace.firstColumnRatio')"
              :min="1"
              :max="99"
              :model-value="quickRatio"
              :value-text="`${quickRatio}% : ${100 - quickRatio}%`"
              show-value
              @change="changeQuickRatio"
              @commit="commit"
            />
          </designer-field>
          <div
            data-component="table-structure__frame"
            class="overflow-hidden rounded-[var(--td-radius-default)] border border-edge"
          >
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
                    '--table-preview-resize-handle-width': `${RESIZE_HANDLE_WIDTH}px`,
                    '--table-preview-width-scale': previewLayout.widthScale,
                  }"
                  @paste.capture="pasteCells"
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
                        class="text-ink-dim text-center text-compact whitespace-nowrap"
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
                        :data-drop="columnDrag.position(index)"
                        @dragover="columnDrag.over($event, index)"
                        @dragleave="columnDrag.leave($event, index)"
                        @drop="columnDrag.drop(index)"
                      >
                        <div
                          class="flex min-w-0 items-center overflow-clip"
                          :class="
                            !widthOnly &&
                            (index === tableProps.columns.length - 1
                              ? 'pe-(--table-preview-resize-handle-width)'
                              : 'pe-[calc(var(--table-preview-resize-handle-width)/2)]')
                          "
                        >
                          <button
                            data-component="table-structure__column-button"
                            type="button"
                            class="flex min-w-0 flex-1 flex-col justify-center text-ink text-left bg-transparent border-0"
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
                            @dragstart="!widthOnly && columnDrag.start(index)"
                            @dragend="columnDrag.end"
                          >
                            <span class="truncate">
                              {{ columnLabel(index) }}
                            </span>
                            <span
                              v-if="column.rowNumber"
                              class="w-full truncate text-ink-dim text-compact"
                              :class="bem('table-structure__binding')"
                            >
                              {{ trans('designer.fieldTable.rowNumberLabel') }}
                            </span>
                            <span
                              v-else-if="column.bind"
                              class="w-full truncate text-ink-dim text-compact"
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
                          v-if="
                            !widthOnly || index < tableProps.columns.length - 1
                          "
                          v-bind="popupProps"
                          :visible="blockedColumn === index"
                          :content="
                            trans(
                              index === tableProps.columns.length - 1
                                ? 'designer.tableStructure.outerResizeLimit'
                                : 'designer.tableStructure.resizeLimit',
                            )
                          "
                          placement="top"
                        >
                          <button
                            data-test-part="table-structure__resize"
                            type="button"
                            class="absolute z-1 grid w-(--table-preview-resize-handle-width) cursor-col-resize touch-none place-items-center border-0 bg-transparent p-0 text-ink-dim"
                            :class="[
                              bem('table-structure__resize'),
                              index === tableProps.columns.length - 1
                                ? 'end-0'
                                : '-end-[calc(var(--table-preview-resize-handle-width)/2)]',
                            ]"
                            :style="{
                              bottom: `${resizeHandleBands[index]?.bottom ?? 0}%`,
                              top: `${resizeHandleBands[index]?.top ?? 0}%`,
                            }"
                            :aria-label="resizeColumnLabel(index)"
                            :title="resizeColumnLabel(index)"
                            @pointerdown.stop="resizeColumn($event, index)"
                            @click="selectColumn(index)"
                          >
                            <icon
                              name="drag"
                              class="pointer-events-none size-3.5 max-h-full"
                            />
                          </button>
                        </t-popup>
                      </th>
                    </tr>
                    <template v-if="headerCount">
                      <tr v-for="(row, rowIndex) in headerRows" :key="rowIndex">
                        <th
                          v-if="!widthOnly"
                          data-component="table-structure__gutter"
                          class="text-ink-dim text-center text-compact whitespace-nowrap"
                          scope="row"
                        >
                          <popup-layer-dropdown
                            :options="rowActions('header', rowIndex)"
                            trigger="click"
                            @click="runRowAction($event, 'header', rowIndex)"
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
                            :style="
                              cellColors(
                                resolveTableCellAppearance(tableProps, {
                                  column: tableProps.columns[colIndex],
                                  kind: 'header',
                                  sourceRowIndex: rowIndex,
                                }),
                              )
                            "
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
                              @dragstart.prevent
                            >
                              <variable-text-field
                                compact
                                multiline
                                :max-lines="3"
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
                    <tr
                      v-for="(row, rowIndex) in bodyRows"
                      :key="rowIndex"
                      data-component="table-structure__body-row"
                      class="relative data-[dragging=true]:opacity-50"
                      :data-dragging="dragRow === rowIndex"
                      :data-drop="rowDrag.position(rowIndex)"
                      @dragover="rowDrag.over($event, rowIndex)"
                      @dragleave="rowDrag.leave($event, rowIndex)"
                      @drop="rowDrag.drop(rowIndex)"
                    >
                      <th
                        data-component="table-structure__gutter"
                        class="text-ink-dim text-center text-compact whitespace-nowrap"
                        scope="row"
                      >
                        <span class="flex items-center justify-center">
                          <span
                            data-test-part="table-structure__row-handle"
                            class="inline-flex min-w-0 cursor-grab items-center gap-0.5"
                            draggable="true"
                            :title="
                              trans('designer.tableStructure.dragBodyRow', {
                                row: rowIndex + 1,
                              })
                            "
                            @dragstart="rowDrag.start(rowIndex)"
                            @dragend="rowDrag.end"
                          >
                            <icon name="drag" class="h-3 w-3 shrink-0" />
                            {{ rowIndex + 1 }}
                          </span>
                          <popup-layer-dropdown
                            :options="rowActions('body', rowIndex)"
                            trigger="click"
                            @click="runRowAction($event, 'body', rowIndex)"
                          >
                            <t-button
                              variant="text"
                              shape="square"
                              size="small"
                              class="shrink-0"
                              :aria-label="
                                trans(
                                  'designer.tableStructure.bodyRowActions',
                                  { row: rowIndex + 1 },
                                )
                              "
                            >
                              <icon name="dots" class="h-3.5 w-3.5" />
                            </t-button>
                          </popup-layer-dropdown>
                        </span>
                      </th>
                      <template
                        v-for="(_, colIndex) in tableProps.columns"
                        :key="colIndex"
                      >
                        <td
                          v-if="!bodyMap.covered.has(`${rowIndex}:${colIndex}`)"
                          data-component="table-structure__body-cell"
                          class="relative cursor-cell leading-tight"
                          :style="bodyCellStyle(rowIndex, colIndex)"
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
                            class="min-h-(--table-preview-content-min-height) content-center"
                          >
                            <div
                              data-component="table-structure__cell-preview"
                              class="overflow-hidden text-ellipsis"
                              :data-editing="
                                inlineEditing &&
                                bodyCell?.row === rowIndex &&
                                bodyCell?.col === colIndex
                              "
                            >
                              <variable-text-preview
                                v-if="row[colIndex]?.includes('{{')"
                                :text="row[colIndex]"
                                class="overflow-hidden text-ellipsis"
                              />
                              <template v-else>
                                {{ row[colIndex] || '\u00a0' }}
                              </template>
                            </div>
                          </div>
                          <div
                            v-if="
                              inlineEditing &&
                              bodyCell?.row === rowIndex &&
                              bodyCell?.col === colIndex
                            "
                            data-component="table-structure__cell-editor"
                            class="pointer-events-none absolute inset-0 flex items-center"
                            @pointerdown.stop
                            @click.stop
                            @dblclick.stop
                          >
                            <variable-text-field
                              :ref="setInlineEditor"
                              v-model="activeText"
                              compact
                              multiline
                              :max-lines="1"
                              :shortcuts="editorShortcuts"
                              class="pointer-events-auto flex min-h-(--table-preview-editor-height) items-center"
                              :aria-label="
                                trans('designer.fieldTable.cellContent')
                              "
                              @commit="commitText"
                              @leave="resetEditing"
                            />
                          </div>
                        </td>
                      </template>
                    </tr>
                    <tr v-if="!bodyRows.length && tableProps.columns.length">
                      <td
                        :colspan="tableProps.columns.length + 1"
                        class="bg-panel-2 text-center text-ink-dim text-xs"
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
                        data-component="table-structure__sample-cell"
                        :style="
                          cellColors(
                            resolveTableCellAppearance(previewTable, cell),
                          )
                        "
                        :colspan="cell.colSpan"
                        :rowspan="cell.rowSpan"
                        :role="widthOnly ? undefined : 'gridcell'"
                        :aria-readonly="widthOnly ? undefined : true"
                      >
                        <button
                          data-component="table-structure__data"
                          type="button"
                          class="flex items-center gap-2 w-full overflow-clip text-left bg-transparent border-0 cursor-pointer"
                          :class="bem('table-structure__data')"
                          :aria-label="columnLabel(cell.col)"
                          @click="selectColumn(cell.col)"
                        >
                          <icon name="table" class="h-3.5 w-3.5 shrink-0" />
                          <span class="min-w-0 truncate">
                            {{ cell.text || '\u00a0' }}
                          </span>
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
              @click="insertRow('body')"
            >
              <icon name="plus" class="h-3.5 w-3.5" />
              {{ trans('designer.tableStructure.addBodyRow') }}
            </button>
          </div>
        </div>
      </component>
      <field-table-cell-style
        v-if="styleCells.length"
        :key="styleAddress"
        :address="styleAddress"
        :appearance="selectionAppearance"
        :has-overrides="hasCellStyleOverride"
        @update:override="grid.setSelectionStyle"
      />
      <form-block
        v-if="
          pages &&
          !pages.frames.value.length &&
          !widthOnly &&
          tableProps.columns.length
        "
        :title="`${columnLabel(selectedColumnIndex)} · ${tableProps.columns[selectedColumnIndex].title}`"
        data-part="table-column-quick"
      >
        <template #actions>
          <t-button
            size="small"
            variant="outline"
            :disabled="tableProps.columns.length < 2"
            @click="stepColumn(-1)"
          >
            {{ trans('designer.tableStructure.previousColumn') }}
          </t-button>
          <t-button
            size="small"
            variant="outline"
            :disabled="tableProps.columns.length < 2"
            @click="stepColumn(1)"
          >
            {{ trans('designer.tableStructure.nextColumn') }}
          </t-button>
          <t-button
            data-part="open-column"
            size="small"
            variant="text"
            @click="openColumnPage('column')"
          >
            <span class="inline-flex items-center gap-1">
              {{ trans('designer.tableStructure.advancedColumn') }}
              <icon name="chevron-right" class="h-3.5 w-3.5" />
            </span>
          </t-button>
        </template>
        <field-table
          :key="selectedColumnIndex"
          :props-object="model"
          :bindings="bindings"
          :column-index="selectedColumnIndex"
          table-mode="columns"
          embedded
          quick
          @update:props-object="updateProps"
          @commit="commit"
          @open-media="openColumnPage('media')"
        />
      </form-block>
      <form-block
        v-if="(!pages || widthOnly) && tableProps.columns.length"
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
  --table-preview-editor-height: max(
    calc(8 * var(--spacing)),
    var(--td-comp-size-m)
  );
  --table-preview-cell-padding: var(--spacing);
  --table-preview-columns-width: calc(
    (
        max(100cqi, var(--table-preview-minimum-width)) -
          var(--table-preview-gutter-width)
      ) *
      var(--table-preview-width-scale)
  );
  width: calc(
    var(--table-preview-columns-width) + var(--table-preview-gutter-width)
  );
  border-style: hidden;
  background: var(--color-paper);
}

[data-component='table-structure__table']
  col:not([data-component='table-structure__gutter-col']) {
  width: calc(
    var(--table-preview-columns-width) * var(--table-preview-column-ratio)
  );
}

[data-component='table-structure__gutter-col'] {
  width: var(--table-preview-gutter-width);
}

[data-component='table-structure__table']
  [data-component='table-structure__gutter'] {
  padding: 0;
}

[data-component='table-structure__add-column'] > span {
  writing-mode: vertical-rl;
}

[data-component='table-structure__body-row'][data-drop]::after {
  position: absolute;
  z-index: 2;
  inset-inline: 0;
  height: 2px;
  background: var(--td-brand-color);
  content: '';
  pointer-events: none;
}

[data-component='table-structure__body-row'][data-drop='before']::after {
  top: 0;
}

[data-component='table-structure__body-row'][data-drop='after']::after {
  bottom: 0;
}

[data-component='table-structure__header'][data-selected='true'],
[data-component='table-structure__body-cell'][data-selected='true'] {
  box-shadow: inset 0 0 0 2px var(--td-brand-color);
}

[data-component='table-structure__header'],
[data-component='table-structure__body-cell'],
[data-component='table-structure__sample-cell'] {
  background-color: var(--table-preview-cell-background, var(--color-paper));
}

[data-component='table-structure__column'],
[data-component='table-structure__gutter'] {
  background-color: var(--color-panel-2);
}
[data-component='table-structure__table'] tr {
  height: calc(
    var(--table-preview-editor-height) + 2 * var(--table-preview-cell-padding) +
      var(--table-preview-border-width)
  );
}

[data-component='table-structure__body-cell'] {
  --table-preview-content-min-height: max(
    var(--table-preview-editor-height),
    calc(1lh + 2 * (var(--spacing) + var(--table-preview-border-width)))
  );
}

[data-component='table-structure__cell-preview'][data-editing='true'] {
  visibility: hidden;
}

[data-component='table-structure__body-cell']
  :deep([data-component='variable-text__chip']) {
  font: inherit;
  white-space: inherit;
}

[data-component='table-structure__cell-preview']
  :deep([data-component='variable-text__chip']:not([data-invalid='true'])) {
  color: inherit;
}

[data-component='table-structure__cell-editor']
  :deep([data-component='variable-text__editor']) {
  --variable-text-line-height: 1lh;
  min-block-size: calc(1lh + 2 * var(--variable-text-padding-block));
  color: inherit;
  font: inherit;
  text-align: start;
}

[data-component='table-structure__table'] th,
[data-component='table-structure__table'] td {
  padding-block: var(--table-preview-cell-padding);
  padding-inline: 0;
  border: var(--table-preview-border-width) solid var(--color-edge);
  font-weight: normal;
}
[data-component='table-structure__header'],
[data-component='table-structure__body-cell'] {
  overflow: clip;
}
[data-component='table-structure__header-input'],
[data-component='table-structure__cell-preview'],
[data-component='table-structure__cell-editor'] {
  padding-inline: min(var(--table-preview-cell-padding), 5%);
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

[data-component='table-structure__cell-editor']
  :deep([data-component='variable-text']),
[data-component='table-structure__header-input']
  :deep([data-component='variable-text']) {
  background: transparent;
}
[data-component='table-structure__header-input']
  :deep([data-component='variable-text__editor']) {
  color: inherit;
  font: inherit;
  line-height: var(--variable-text-line-height);
}
</style>
