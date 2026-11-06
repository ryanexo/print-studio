<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  TableCellMerge,
  TableColumn,
  TableMergeRule,
  TableProps,
  TableSummary,
} from '@/elements/shared/table-style'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { isPlainObject } from '@/core/data-context'
import { useEditorContext } from '@/designer/context/editor-context'
import { useInspectorLayout } from '@/designer/context/inspector-layout'
import HintText from '@/designer/ui/hint-text.vue'
import Icon from '@/designer/ui/icon.vue'
import { reindexTableColumns } from '@/elements/shared/table-structure'
import {
  normalizeTableMergeRules,
  normalizeTableProps,
} from '@/elements/shared/table-style'
import { trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'
import FieldColor from './field-color.vue'
import FieldTableMergeRules from './field-table-merge-rules.vue'

const props = defineProps<{
  /** 节点数据绑定：bindings.rows 为行数据数组路径，列绑定字段相对其解析 */
  bindings?: Record<string, string>
  columnIndex?: number
  embedded?: boolean
  expanded?: boolean
  showMergeRules?: boolean
  /** 只读输入，编辑副本经 update:propsObject 提交 */
  propsObject: Record<string, unknown>
  tableMode: 'columns' | 'headers' | 'rows' | 'summary'
}>()

const emit = defineEmits<{
  commit: []
  'update:propsObject': [value: Record<string, unknown>]
}>()

const store = useEditorContext().store()
/** 属性区展示形态：弹窗宽容器用表格式行编辑，侧栏窄容器用逐行卡片 */
const layout = useInspectorLayout()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

/* ------------------------------------------------------------------ */
/* 本地编辑副本：ref 保证拖拽等连续编辑可响应，propsObject 变化时回同步   */
/* ------------------------------------------------------------------ */

const columns = ref<TableColumn[]>([])
const rows = ref<string[][]>([])
const merges = ref<TableCellMerge[]>([])
const mergeRules = ref<TableMergeRule[]>([])
const columnPatch = ref<Record<string, unknown>>({})
const summary = ref<TableSummary>({
  columns: {},
  enabled: false,
  position: 'bottom',
  scope: 'lastPage',
})

function syncFromProps(): void {
  columnPatch.value = {}
  mergeRules.value = normalizeTableMergeRules(props.propsObject.mergeRules)
  columns.value = (
    (props.propsObject.columns as TableColumn[] | undefined) ?? []
  ).map((column) => {
    return { ...column }
  })
  // 行数据矩形化：按列数补空 / 截断，保证网格显式占位与 v-model 不越界写
  const columnWidth = columns.value.length
  rows.value = ((props.propsObject.rows as string[][] | undefined) ?? []).map(
    (row) => {
      return Array.from({ length: columnWidth }, (_, index) => {
        const cell = row[index]
        return typeof cell === 'string' ? cell : ''
      })
    },
  )
  merges.value = (
    (props.propsObject.merges as TableCellMerge[] | undefined) ?? []
  ).map((merge) => {
    return { ...merge }
  })
  const rawSummary = props.propsObject.summary
  if (isPlainObject(rawSummary)) {
    summary.value = {
      columns: { ...(rawSummary.columns as TableSummary['columns']) },
      enabled: rawSummary.enabled === true,
      position: rawSummary.position === 'top' ? 'top' : 'bottom',
      scope: rawSummary.scope === 'eachPage' ? 'eachPage' : 'lastPage',
      style: isPlainObject(rawSummary.style)
        ? { ...rawSummary.style }
        : undefined,
    }
  }
}

syncFromProps()
watch(() => props.propsObject, syncFromProps)

function commit(): void {
  emit('update:propsObject', {
    ...props.propsObject,
    ...columnPatch.value,
    columns: columns.value,
    mergeRules: mergeRules.value,
    merges: merges.value,
    rows: rows.value,
    summary: summary.value,
  })
  emit('commit')
}

const columnCount = computed(() => {
  return columns.value.length
})

/** 行数据网格列模板：序号列 + 每列一个输入 + 操作列 */
const sheetGridColumns = computed(() => {
  return `28px repeat(${Math.max(1, columnCount.value)}, minmax(0, 1fr)) 28px`
})

/** 行数据绑定的数组路径（如 data.items）；未绑定时列不可从数据源选取 */
const rowsBinding = computed(() => {
  if (props.tableMode === 'headers') {
    return undefined
  }
  return props.bindings?.rows
})

/* ------------------------------------------------------------------ */
/* 列定义模式                                                          */
/* ------------------------------------------------------------------ */

const alignOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.leftAlignOption'), value: 'left' },
    { label: trans('designer.fieldTable.centerAlignOption'), value: 'center' },
    { label: trans('designer.fieldTable.rightAlignOption'), value: 'right' },
  ]
})

const vAlignOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.topAlignOption'), value: 'top' },
    { label: trans('designer.fieldTable.middleAlignOption'), value: 'middle' },
    { label: trans('designer.fieldTable.bottomAlignOption'), value: 'bottom' },
  ]
})

const widthModeOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.widthWeightOption'), value: 'weight' },
    {
      label: trans('designer.fieldTable.widthPercentOption'),
      value: 'percent',
    },
    { label: trans('designer.fieldTable.widthFixedOption'), value: 'fixed' },
  ]
})

const formatTypeOptions = computed(() => {
  return [
    { label: trans('designer.fieldTable.formatNoneOption'), value: 'none' },
    { label: trans('designer.fieldTable.formatNumberOption'), value: 'number' },
    {
      label: trans('designer.fieldTable.formatThousandOption'),
      value: 'thousand',
    },
    {
      label: trans('designer.fieldTable.formatCurrencyOption'),
      value: 'currency',
    },
    { label: trans('designer.fieldTable.formatDateOption'), value: 'date' },
    { label: trans('designer.fieldTable.formatUpperOption'), value: 'upper' },
    { label: trans('designer.fieldTable.formatLowerOption'), value: 'lower' },
  ]
})

/** 正在为该列选取绑定字段（列索引）；null 表示选择器关闭 */
const pickingColumnIndex = ref<null | number>(null)

/** 展开高级设置的列索引；null 表示全部收起 */
const expandedColumnIndex = ref<null | number>(null)

const pickingColumnBind = computed(() => {
  if (pickingColumnIndex.value === null) {
    return ''
  }
  return columns.value[pickingColumnIndex.value]?.bind ?? ''
})

function ensureColumnFormat(
  column: TableColumn,
): NonNullable<TableColumn['format']> {
  if (!column.format) {
    column.format = { type: 'none' }
  }
  return column.format
}

function addColumn(): void {
  applyColumnOrder(
    [
      ...columns.value.map((_, index) => {
        return index
      }),
      -1,
    ],
    {
      align: 'left',
      title: trans('designer.fieldTable.defaultColumnTitle', {
        columnNumber: columns.value.length + 1,
      }),
      width: 1,
    },
  )
}

function removeColumnAt(index: number): void {
  applyColumnOrder(
    columns.value
      .map((_, columnIndex) => {
        return columnIndex
      })
      .filter((columnIndex) => {
        return columnIndex !== index
      }),
  )
  if (expandedColumnIndex.value === index) {
    expandedColumnIndex.value = null
  }
}

/** 列拖拽排序（HTML5 DnD，同图层面板交互） */
const dragColumnIndex = ref<null | number>(null)
const dragOverColumnIndex = ref<null | number>(null)

function moveColumn(from: number, to: number): void {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= columnCount.value ||
    to >= columnCount.value
  ) {
    return
  }
  const order = columns.value.map((_, index) => {
    return index
  })
  const [movedIndex] = order.splice(from, 1)
  order.splice(to, 0, movedIndex)
  applyColumnOrder(order)
}

function applyColumnOrder(order: number[], insertedColumn?: TableColumn): void {
  const source = normalizeTableProps({
    ...props.propsObject,
    ...columnPatch.value,
    columns: columns.value,
    rows: rows.value,
    merges: merges.value,
    mergeRules: mergeRules.value,
    summary: summary.value,
  }) as unknown as TableProps
  const result = reindexTableColumns(source, order, insertedColumn)
  if (!result) {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
    return
  }
  columnPatch.value = { ...result }
  columns.value = result.columns
  rows.value = result.rows
  merges.value = result.merges ?? []
  mergeRules.value = result.mergeRules ?? []
  summary.value = result.summary
}

function onColumnDragStart(index: number): void {
  dragColumnIndex.value = index
}

function onColumnDragOver(event: DragEvent, index: number): void {
  event.preventDefault()
  dragOverColumnIndex.value = index
}

function onColumnDrop(index: number): void {
  if (dragColumnIndex.value !== null) {
    moveColumn(dragColumnIndex.value, index)
    commit()
  }
  dragColumnIndex.value = null
  dragOverColumnIndex.value = null
}

function onColumnDragEnd(): void {
  dragColumnIndex.value = null
  dragOverColumnIndex.value = null
}

function addNewColumn(): void {
  addColumn()
  commit()
}

function removeColumnEntry(index: number): void {
  removeColumnAt(index)
  commit()
}

function openColumnBinding(index: number): void {
  if (!rowsBinding.value) {
    return
  }
  pickingColumnIndex.value = index
}

function closeColumnBinding(): void {
  pickingColumnIndex.value = null
}

/** 选中字段写入列绑定（相对行数据元素的路径）并提交 */
function applyColumnBinding(path: string): void {
  const index = pickingColumnIndex.value
  closeColumnBinding()
  const column = index === null ? undefined : columns.value[index]
  if (!column) {
    return
  }
  column.bind = path
  commit()
}

/* ------------------------------------------------------------------ */
/* 默认数据模式（含静态合并编辑）                                        */
/* ------------------------------------------------------------------ */

const selectedCell = ref<null | { col: number; row: number }>(null)

function selectCell(row: number, col: number): void {
  selectedCell.value = { col, row }
}

/** 选中单元格所在合并区域的锚点与跨度（无合并时即自身，index = -1） */
function selectedAnchor(): null | {
  col: number
  colspan: number
  index: number
  row: number
  rowspan: number
} {
  const cell = selectedCell.value
  if (!cell) {
    return null
  }
  for (let index = 0; index < merges.value.length; index++) {
    const merge = merges.value[index]
    const colEnd = merge.col + merge.colspan
    const rowEnd = merge.row + merge.rowspan
    if (
      cell.col >= merge.col &&
      cell.col < colEnd &&
      cell.row >= merge.row &&
      cell.row < rowEnd
    ) {
      return {
        col: merge.col,
        colspan: merge.colspan,
        index,
        row: merge.row,
        rowspan: merge.rowspan,
      }
    }
  }
  return {
    col: cell.col,
    colspan: 1,
    index: -1,
    row: cell.row,
    rowspan: 1,
  }
}

/** 候选合并区域（锚点扩展后）是否与其他合并相交（锚点自身所在合并除外） */
function mergeRegionOverlaps(
  anchor: {
    col: number
    colspan: number
    index: number
    row: number
    rowspan: number
  },
  colspan: number,
  rowspan: number,
): boolean {
  const colEnd = anchor.col + colspan
  const rowEnd = anchor.row + rowspan
  return merges.value.some((merge, mergeIndex) => {
    if (mergeIndex === anchor.index) {
      return false
    }
    return (
      anchor.col < merge.col + merge.colspan &&
      colEnd > merge.col &&
      anchor.row < merge.row + merge.rowspan &&
      rowEnd > merge.row
    )
  })
}

const canMergeRight = computed(() => {
  const anchor = selectedAnchor()
  return (
    anchor !== null &&
    columnCount.value > 0 &&
    rows.value.length > 0 &&
    anchor.col + anchor.colspan < columnCount.value &&
    !mergeRegionOverlaps(anchor, anchor.colspan + 1, anchor.rowspan)
  )
})

const canMergeDown = computed(() => {
  const anchor = selectedAnchor()
  return (
    anchor !== null &&
    columnCount.value > 0 &&
    rows.value.length > 0 &&
    anchor.row + anchor.rowspan < rows.value.length &&
    !mergeRegionOverlaps(anchor, anchor.colspan, anchor.rowspan + 1)
  )
})

const canCancelMerge = computed(() => {
  const anchor = selectedAnchor()
  return anchor !== null && anchor.index >= 0
})

function applyMergeSpan(
  anchor: {
    col: number
    colspan: number
    index: number
    row: number
    rowspan: number
  },
  colspan: number,
  rowspan: number,
): void {
  const entry: TableCellMerge = {
    col: anchor.col,
    colspan,
    row: anchor.row,
    rowspan,
  }
  if (anchor.index >= 0) {
    merges.value.splice(anchor.index, 1, entry)
  } else {
    merges.value.push(entry)
  }
  commit()
}

function mergeRight(): void {
  const anchor = selectedAnchor()
  if (!anchor || !canMergeRight.value) {
    return
  }
  applyMergeSpan(anchor, anchor.colspan + 1, anchor.rowspan)
}

function mergeDown(): void {
  const anchor = selectedAnchor()
  if (!anchor || !canMergeDown.value) {
    return
  }
  applyMergeSpan(anchor, anchor.colspan, anchor.rowspan + 1)
}

function cancelMerge(): void {
  const anchor = selectedAnchor()
  if (!anchor || anchor.index < 0) {
    return
  }
  merges.value.splice(anchor.index, 1)
  commit()
}

/** 合并覆盖集：渲染 sheet 时跳过非锚点单元格 */
const coveredCells = computed(() => {
  const set = new Set<string>()
  for (const merge of merges.value) {
    for (let r = merge.row; r < merge.row + merge.rowspan; r++) {
      for (let c = merge.col; c < merge.col + merge.colspan; c++) {
        if (r !== merge.row || c !== merge.col) {
          set.add(`${r}:${c}`)
        }
      }
    }
  }
  return set
})

function mergeAt(row: number, col: number): null | TableCellMerge {
  for (const merge of merges.value) {
    if (merge.row === row && merge.col === col) {
      return merge
    }
  }
  return null
}

/** 网格显式占位：普通单元格占一格，合并锚点按跨度跨行跨列 */
function sheetCellStyle(row: number, col: number): Record<string, string> {
  const merge = mergeAt(row, col)
  if (merge) {
    return {
      gridColumn: `${col + 2} / span ${merge.colspan}`,
      gridRow: `${row + 2} / span ${merge.rowspan}`,
    }
  }
  return {
    gridColumn: String(col + 2),
    gridRow: String(row + 2),
  }
}

/** 合并锚点悬浮说明：告知当前合并的实际跨度 */
function mergedCellTitle(row: number, col: number): string | undefined {
  const merge = mergeAt(row, col)
  if (!merge) {
    return undefined
  }
  return trans('designer.fieldTable.mergedCellTitle', {
    colspan: merge.colspan,
    rowspan: merge.rowspan,
  })
}

function addRow(): void {
  const width = Math.max(1, columnCount.value)
  rows.value.push(
    Array.from({ length: width }, () => {
      return ''
    }),
  )
}

function removeRowAt(index: number): void {
  rows.value.splice(index, 1)
  // 锚点在被删行的合并整段移除，跨越被删行的收缩一行，其余按行平移；
  // 收缩后退化成单格（无跨度）的合并一并清理
  merges.value = merges.value
    .filter((merge) => {
      return merge.row !== index
    })
    .map((merge) => {
      if (merge.row > index) {
        return { ...merge, row: merge.row - 1 }
      }
      if (merge.row + merge.rowspan > index) {
        return { ...merge, rowspan: merge.rowspan - 1 }
      }
      return merge
    })
    .filter((merge) => {
      return merge.colspan > 1 || merge.rowspan > 1
    })
}

function addNewRow(): void {
  addRow()
  commit()
}

function removeRowEntry(index: number): void {
  removeRowAt(index)
  commit()
}

/* ------------------------------------------------------------------ */
/* 汇总列配置模式                                                       */
/* ------------------------------------------------------------------ */

const summaryTypeOptions = computed(() => {
  return [
    {
      label: trans('designer.fieldTable.summaryTypeNoneOption'),
      value: 'none',
    },
    {
      label: trans('designer.fieldTable.summaryTypeSumOption'),
      value: 'sum',
    },
    {
      label: trans('designer.fieldTable.summaryTypeTextOption'),
      value: 'text',
    },
  ]
})

function summaryEntry(index: number): {
  text?: string
  type: 'none' | 'sum' | 'text'
} {
  const key = String(index)
  if (!summary.value.columns[key]) {
    summary.value.columns[key] = { text: '', type: 'none' }
  }
  return summary.value.columns[key]
}

function setSummaryType(index: number, type: string): void {
  const entry = summaryEntry(index)
  entry.type = type === 'sum' || type === 'text' ? type : 'none'
  if (entry.type === 'text' && entry.text === undefined) {
    entry.text = ''
  }
  commit()
}

function setSummaryText(index: number, text: string): void {
  summaryEntry(index).text = text
}
</script>

<template>
  <div class="field-table">
    <!-- ============================== 列定义 ============================== -->
    <template v-if="tableMode === 'columns'">
      <hint-text
        v-if="!rowsBinding && !embedded"
        :text="trans('designer.fieldTable.bindRowsFirstTitle')"
      />
      <div
        v-for="(column, index) in columns"
        v-show="columnIndex === undefined || columnIndex === index"
        :key="index"
        class="field-table__entry field-table__entry--sortable"
        :class="{
          'field-table__entry--wide': layout === 'wide',
          'field-table__entry--drop':
            dragOverColumnIndex === index && dragColumnIndex !== index,
          'field-table__entry--dragging': dragColumnIndex === index,
        }"
        :draggable="!embedded"
        @dragstart="onColumnDragStart(index)"
        @dragover="onColumnDragOver($event, index)"
        @drop="onColumnDrop(index)"
        @dragend="onColumnDragEnd"
      >
        <span
          v-if="!embedded"
          class="field-table__grip"
          :title="trans('designer.fieldTable.dragColumnTitle')"
        >
          <icon name="drag" class="h-3.5 w-3.5" />
        </span>
        <div v-if="!embedded" class="field-table__entry-head">
          <designer-field
            v-if="!embedded"
            :label="trans('designer.fieldTable.columnTitleLabel')"
            class="min-w-0 flex-1"
          >
            <t-input
              v-model="column.title"
              :placeholder="trans('designer.fieldTable.columnTitlePlaceholder')"
              @blur="commit"
            />
          </designer-field>
          <t-button
            v-if="!embedded"
            variant="text"
            shape="square"
            :title="
              expandedColumnIndex === index
                ? trans('designer.fieldTable.collapseColumnTitle')
                : trans('designer.fieldTable.expandColumnTitle')
            "
            :aria-label="trans('designer.fieldTable.expandColumnTitle')"
            @click="
              expandedColumnIndex = expandedColumnIndex === index ? null : index
            "
          >
            <icon
              :name="
                expandedColumnIndex === index ? 'chevron-down' : 'chevron-right'
              "
              class="h-3.5 w-3.5"
            />
          </t-button>
          <t-button
            v-if="!embedded"
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('designer.fieldTable.deleteColumnTitle')"
            :aria-label="trans('designer.fieldTable.deleteColumnTitle')"
            @click="removeColumnEntry(index)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </div>
        <div class="field-table__entry-body">
          <designer-field
            :label="trans('designer.fieldTable.bindingPlaceholder')"
            :help="trans('designer.fieldTable.bindingTitle')"
          >
            <t-input v-model="column.bind" :spellcheck="false" @blur="commit" />
            <template #actions>
              <t-button
                variant="text"
                shape="square"
                :disabled="!rowsBinding"
                :title="
                  rowsBinding
                    ? trans('designer.fieldTable.pickFieldButtonTitle')
                    : trans('designer.fieldTable.bindRowsFirstTitle')
                "
                :aria-label="trans('designer.fieldTable.pickFieldButtonTitle')"
                @click="openColumnBinding(index)"
              >
                <icon name="link" class="h-3.5 w-3.5" />
              </t-button>
            </template>
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.widthModeTitle')">
            <div class="field-table__width">
              <t-select
                :model-value="column.widthMode ?? 'weight'"
                :popup-props="popupProps"
                :options="widthModeOptions"
                class="field-table__width-mode"
                @popup-visible-change="onVisibleChange"
                @update:model-value="
                  function (value: unknown) {
                    column.widthMode = String(value) as TableColumn['widthMode']
                    commit()
                  }
                "
              />
              <t-input-number
                v-model="column.width"
                theme="normal"
                :min="0.2"
                :step="0.1"
                :suffix="
                  column.widthMode === 'percent'
                    ? trans('designer.fieldTable.widthUnit')
                    : column.widthMode === 'fixed'
                      ? trans('elements.tableElement.distanceUnit')
                      : undefined
                "
                @blur="commit"
              />
            </div>
          </designer-field>
        </div>
        <!-- 高级设置：对齐 / 字体 / 颜色 / 格式化 / 空值 / 动态合并 / 宽度钳制 -->
        <div
          v-if="expanded || expandedColumnIndex === index"
          class="field-table__advanced"
        >
          <designer-field :label="trans('designer.fieldTable.alignTitle')">
            <t-select
              v-model="column.align"
              :popup-props="popupProps"
              :options="alignOptions"
              @popup-visible-change="onVisibleChange"
              @change="commit"
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.vAlignTitle')">
            <t-select
              :model-value="column.vAlign ?? 'middle'"
              :popup-props="popupProps"
              :options="vAlignOptions"
              @popup-visible-change="onVisibleChange"
              @update:model-value="
                function (value: unknown) {
                  column.vAlign = String(value) as TableColumn['vAlign']
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.fontSizeTitle')">
            <t-input-number
              :model-value="column.fontSize ?? 9"
              theme="normal"
              :min="4"
              :max="60"
              :step="0.5"
              :suffix="trans('elements.tableElement.fontSizeUnit')"
              @update:model-value="
                function (value: unknown) {
                  column.fontSize = Number(value)
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.boldTitle')">
            <t-switch
              :model-value="column.bold === true"
              @update:model-value="
                function (value: unknown) {
                  column.bold = value === true
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.textColorTitle')">
            <field-color
              :model-value="column.color ?? ''"
              @update:model-value="
                function (value: unknown) {
                  column.color = String(value)
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.backgroundTitle')">
            <field-color
              :model-value="column.background ?? ''"
              allow-none
              @update:model-value="
                function (value: unknown) {
                  column.background = String(value)
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.wrapTitle')">
            <t-switch
              :model-value="column.wrap !== false"
              @update:model-value="
                function (value: unknown) {
                  column.wrap = value === true
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.formatTitle')">
            <div class="field-table__stack">
              <t-select
                :model-value="column.format?.type ?? 'none'"
                :popup-props="popupProps"
                :options="formatTypeOptions"
                @popup-visible-change="onVisibleChange"
                @update:model-value="
                  function (value: unknown) {
                    ensureColumnFormat(column).type = String(
                      value,
                    ) as NonNullable<TableColumn['format']>['type']
                    commit()
                  }
                "
              />
              <t-input-number
                v-if="
                  column.format?.type === 'number' ||
                  column.format?.type === 'thousand' ||
                  column.format?.type === 'currency'
                "
                :model-value="column.format?.digits ?? 2"
                theme="normal"
                :min="0"
                :max="10"
                :step="1"
                :placeholder="trans('designer.fieldTable.formatDigitsTitle')"
                @update:model-value="
                  function (value: unknown) {
                    ensureColumnFormat(column).digits = Number(value)
                  }
                "
                @blur="commit"
              />
              <t-input
                v-if="column.format?.type === 'date'"
                :model-value="column.format?.pattern ?? 'yyyy-MM-dd'"
                :spellcheck="false"
                :placeholder="
                  trans('designer.fieldTable.formatPatternPlaceholder')
                "
                @update:model-value="
                  function (value: unknown) {
                    ensureColumnFormat(column).pattern = String(value)
                  }
                "
                @blur="commit"
              />
            </div>
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.nullTextTitle')">
            <t-input
              :model-value="column.nullText ?? ''"
              :placeholder="trans('elements.tableElement.nullTextPlaceholder')"
              @update:model-value="
                function (value: unknown) {
                  column.nullText = String(value)
                }
              "
              @blur="commit"
            />
          </designer-field>
          <designer-field
            :label="trans('designer.fieldTable.mergeSameTitle')"
            :help="trans('designer.fieldTable.mergeSameHelp')"
          >
            <t-switch
              :model-value="column.mergeSame === true"
              @update:model-value="
                function (value: unknown) {
                  column.mergeSame = value === true
                  commit()
                }
              "
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.minWidthTitle')">
            <t-input-number
              :model-value="column.minWidthMm ?? 0"
              theme="normal"
              :min="0"
              :max="200"
              :step="1"
              :suffix="trans('elements.tableElement.distanceUnit')"
              @update:model-value="
                function (value: unknown) {
                  column.minWidthMm = Number(value)
                }
              "
              @blur="commit"
            />
          </designer-field>
          <designer-field :label="trans('designer.fieldTable.maxWidthTitle')">
            <t-input-number
              :model-value="column.maxWidthMm ?? 0"
              theme="normal"
              :min="0"
              :max="200"
              :step="1"
              :suffix="trans('elements.tableElement.distanceUnit')"
              @update:model-value="
                function (value: unknown) {
                  column.maxWidthMm = Number(value)
                }
              "
              @blur="commit"
            />
          </designer-field>
        </div>
      </div>
      <t-button v-if="!embedded" block variant="outline" @click="addNewColumn">
        {{ trans('designer.fieldTable.addColumnButton') }}
      </t-button>
      <field-table-merge-rules
        v-if="!embedded || showMergeRules"
        :props-object="propsObject"
        :bindings="bindings"
        @update:props-object="emit('update:propsObject', $event)"
        @commit="emit('commit')"
      />
    </template>

    <!-- ============================== 默认数据 ============================== -->
    <template v-else-if="tableMode === 'rows' || tableMode === 'headers'">
      <hint-text
        v-if="rowsBinding"
        :text="trans('designer.fieldTable.boundRowsHint')"
      />
      <!-- 合并工具条：作用于设计时数据行 -->
      <div class="field-table__merge-bar">
        <t-button
          variant="outline"
          size="small"
          :disabled="!canMergeRight"
          @click="mergeRight"
        >
          {{ trans('designer.fieldTable.mergeRightTitle') }}
        </t-button>
        <t-button
          variant="outline"
          size="small"
          :disabled="!canMergeDown"
          @click="mergeDown"
        >
          {{ trans('designer.fieldTable.mergeDownTitle') }}
        </t-button>
        <t-button
          variant="outline"
          size="small"
          :disabled="!canCancelMerge"
          @click="cancelMerge"
        >
          {{ trans('designer.fieldTable.mergeCancelTitle') }}
        </t-button>
        <hint-text
          size="sm"
          :text="trans('designer.fieldTable.mergeSelectCellHint')"
        />
      </div>
      <!-- 窄容器（属性面板）：逐行卡片，列标题作为输入标签 -->
      <template v-if="layout === 'panel'">
        <div
          v-for="(row, rowIndex) in rows"
          :key="rowIndex"
          class="field-table__entry"
        >
          <div class="field-table__heading">
            <span>{{ rowIndex + 1 }}</span>
            <t-button
              variant="text"
              theme="danger"
              shape="square"
              :title="trans('designer.fieldTable.deleteRowTitle')"
              :aria-label="trans('designer.fieldTable.deleteRowTitle')"
              @click="removeRowEntry(rowIndex)"
            >
              <icon name="trash" class="h-3.5 w-3.5" />
            </t-button>
          </div>
          <designer-field
            v-for="(column, colIndex) in columns"
            :key="colIndex"
            :label="column.title"
          >
            <t-input
              v-model="row[colIndex]"
              :title="mergedCellTitle(rowIndex, colIndex)"
              @focus="selectCell(rowIndex, colIndex)"
              @blur="commit"
            />
          </designer-field>
        </div>
      </template>
      <!-- 宽容器（元素设置弹窗）：整表网格 + 点选合并（全部显式占位） -->
      <div
        v-else
        class="field-table__sheet"
        :style="{ gridTemplateColumns: sheetGridColumns }"
      >
        <span
          class="field-table__sheet-index"
          :style="{ gridColumn: 1, gridRow: 1 }"
        >
          {{ trans('designer.fieldTable.indexColumnTitle') }}
        </span>
        <span
          v-for="(column, index) in columns"
          :key="`head-${index}`"
          class="field-table__sheet-title"
          :style="{ gridColumn: index + 2, gridRow: 1 }"
          :title="column.title"
        >
          {{ column.title }}
        </span>
        <span
          class="field-table__sheet-index"
          :style="{ gridColumn: columnCount + 2, gridRow: 1 }"
        >
          {{ trans('designer.fieldTable.rowActionsColumnTitle') }}
        </span>
        <template v-for="(row, rowIndex) in rows" :key="`row-${rowIndex}`">
          <span
            class="field-table__sheet-index"
            :style="{ gridColumn: 1, gridRow: rowIndex + 2 }"
          >
            {{ rowIndex + 1 }}
          </span>
          <template
            v-for="(column, colIndex) in columns"
            :key="`cell-${rowIndex}-${colIndex}`"
          >
            <t-input
              v-if="!coveredCells.has(`${rowIndex}:${colIndex}`)"
              v-model="row[colIndex]"
              class="field-table__sheet-cell"
              :class="{
                'field-table__sheet-cell--active':
                  selectedCell?.row === rowIndex &&
                  selectedCell?.col === colIndex,
                'field-table__sheet-cell--merged':
                  mergeAt(rowIndex, colIndex) !== null,
              }"
              :style="sheetCellStyle(rowIndex, colIndex)"
              :title="mergedCellTitle(rowIndex, colIndex)"
              @focus="selectCell(rowIndex, colIndex)"
              @blur="commit"
            />
          </template>
          <t-button
            variant="text"
            theme="danger"
            shape="square"
            size="small"
            class="field-table__sheet-delete"
            :style="{ gridColumn: columnCount + 2, gridRow: rowIndex + 2 }"
            :title="trans('designer.fieldTable.deleteRowTitle')"
            :aria-label="trans('designer.fieldTable.deleteRowTitle')"
            @click="removeRowEntry(rowIndex)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </template>
      </div>
      <t-button block variant="outline" @click="addNewRow">
        {{ trans('designer.fieldTable.addRowButton') }}
      </t-button>
      <hint-text
        v-if="columnCount === 0"
        :text="trans('designer.fieldTable.noColumnsMessage')"
      />
    </template>

    <!-- ============================== 汇总列配置 ============================== -->
    <template v-else>
      <div
        v-for="(column, index) in columns"
        :key="index"
        class="field-table__entry"
      >
        <designer-field
          :label="
            column.title || trans('designer.fieldTable.columnTitlePlaceholder')
          "
        >
          <t-select
            :model-value="summary.columns[String(index)]?.type ?? 'none'"
            :popup-props="popupProps"
            :options="summaryTypeOptions"
            @popup-visible-change="onVisibleChange"
            @update:model-value="
              function (value: unknown) {
                setSummaryType(index, String(value))
              }
            "
          />
        </designer-field>
        <designer-field
          v-if="summary.columns[String(index)]?.type === 'text'"
          :label="trans('designer.fieldTable.summaryTextTitle')"
        >
          <t-input
            :model-value="summary.columns[String(index)]?.text ?? ''"
            @update:model-value="
              function (value: unknown) {
                setSummaryText(index, String(value))
              }
            "
            @blur="commit"
          />
        </designer-field>
      </div>
    </template>

    <!-- 列绑定选择器：以行数据绑定的数组为根，输出元素字段相对路径 -->
    <binding-picker
      v-if="pickingColumnIndex !== null"
      :sources="store.dataSource.list"
      mode="field"
      :relative-to="rowsBinding"
      :initial-path="pickingColumnBind"
      :title="trans('designer.fieldTable.pickBindingTitle')"
      @apply="applyColumnBinding"
      @close="closeColumnBinding"
    />
  </div>
</template>

<style scoped>
.field-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
}
.field-table__entry {
  padding: 8px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
}
/* 可排序列卡片：手柄独立于表单区（左缘垂直居中），标题/正文表单按统一标签宽对齐 */
.field-table__entry--sortable {
  position: relative;
  padding-left: 24px;
}
.field-table__entry--dragging {
  opacity: 0.5;
}
.field-table__entry--drop {
  box-shadow: inset 0 2px 0 var(--td-brand-color);
}
/* 宽容器形态：列定义卡片内部双列排布，减少纵向堆叠 */
.field-table__entry--wide .field-table__entry-body {
  display: grid;
  gap: 8px 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.field-table__entry--wide .field-table__advanced {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.field-table__entry--wide .designer-field {
  margin-bottom: 0;
}
.field-table__entry-head {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 6px;
}
.field-table__entry-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field-table__advanced {
  display: grid;
  gap: 8px 12px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--color-edge);
}
.field-table__grip {
  position: absolute;
  top: 50%;
  left: 6px;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--color-ink-dim);
  cursor: grab;
}
.field-table__width {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.field-table__width-mode {
  flex-shrink: 0;
  width: 84px;
}
.field-table__stack {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field-table__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  color: var(--color-ink-dim);
}
.field-table__merge-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
/* 宽容器形态：整表网格（显式占位，支持合并跨行跨列） */
.field-table__sheet {
  display: grid;
  align-items: center;
  gap: 4px 6px;
  width: 100%;
}
.field-table__sheet-title {
  align-self: end;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--color-edge);
  color: var(--color-ink-dim);
  font-size: 11px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.field-table__sheet-index {
  color: var(--color-ink-dim);
  font-size: 11px;
  text-align: center;
}
.field-table__sheet-cell.field-table__sheet-cell--active :deep(input) {
  border-color: var(--td-brand-color);
}
/* 合并锚点：浅色底标识合并区域，配合悬浮提示说明跨度 */
.field-table__sheet-cell.field-table__sheet-cell--merged :deep(input) {
  background-color: var(--td-brand-color-1);
}
.field-table__sheet-delete {
  justify-self: center;
}
</style>
