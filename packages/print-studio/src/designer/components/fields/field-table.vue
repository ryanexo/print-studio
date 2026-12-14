<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { DecimalDisplayOptions } from '../../../core/binding-number-formats'
import type { SchemaFieldType } from '../../../core/types'
import type {
  TableCellFormatType,
  TableColumn,
  TableSummary,
} from '../../../elements/table/table-style'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { isFormatterCompatible } from '../../../core/binding-formatters'
import { isDecimalDisplayFormat } from '../../../core/binding-number-formats'
import {
  createChildContext,
  createDataContext,
  guessColumnBind,
  resolvePath,
} from '../../../core/data-context'
import { buildSampleInput, inferSourceSchema } from '../../../core/data-source'
import { findBindingField } from '../../../core/data-source-path'
import { resolveTableDecimalDisplay } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useInspectorLayout } from '../../context/inspector-layout'
import BindingFieldTrigger from '../binding/binding-field-trigger.vue'
import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'
import SplitTextInput from '../forms/split-text-input.vue'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import FormBlock from '../ui/form-block.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import DecimalDisplayFields from './decimal-display-fields.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTableColumnDisplay from './field-table/field-table-column-display.vue'
import FieldTableColumnStyle from './field-table/field-table-column-style.vue'
import FieldTableMergeRules from './field-table/field-table-merge-rules.vue'
import FieldTableSummary from './field-table/field-table-summary.vue'
import { useTableAxisDrag } from './use-table-axis-drag'
import { useTableColumns } from './use-table-columns'
import { useTableDraft } from './use-table-draft'

const bem = useClassPrefix()
const [DefineRowNumber, ReuseRowNumber] = createReusableTemplate<{
  column: TableColumn
}>()
const props = defineProps<{
  /** 节点数据绑定：bindings.rows 为行数据数组路径，列绑定字段相对其解析 */
  bindings?: Record<string, string>
  columnIndex?: number
  detailPage?: boolean
  elementWidthMm?: number
  embedded?: boolean
  /** 只读输入，编辑副本经 update:propsObject 提交 */
  propsObject: Record<string, unknown>
  /** 网格选区内的快捷编辑，仅展示常用字段。 */
  quick?: boolean
  showMergeRules?: boolean
  tableMode: 'columns' | 'summary'
  widthOnly?: boolean
}>()

const emit = defineEmits<{
  commit: []
  openMedia: []
  'update:propsObject': [value: Record<string, unknown>]
}>()

const store = useEditorContext().store()
/** 属性区展示形态：弹窗宽容器用表格式行编辑，侧栏窄容器用逐行卡片 */
const layout = useInspectorLayout()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const { columns, commit, draft, replace, summary } = useTableDraft(
  () => props.propsObject,
  submitDraft,
)
const {
  addColumn: addNewColumn,
  moveColumn,
  removeColumn,
} = useTableColumns({
  getElementWidthMm: () => props.elementWidthMm,
  getProps: () => draft.value,
  onBlocked() {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
  },
  write(value) {
    replace(value)
    commit()
  },
})
const columnDrag = useTableAxisDrag(moveColumn)
const { source: dragColumnIndex } = columnDrag
/** 行数据绑定的数组路径（如 data.items）；未绑定时列不可从数据源选取 */
const rowsBinding = computed(() => {
  return props.bindings?.rows
})

/* ------------------------------------------------------------------ */
/* 列定义模式                                                          */
/* ------------------------------------------------------------------ */

const columnEntries = computed(() => {
  const index = props.columnIndex
  if (index === undefined) {
    return columns.value.map((column, index) => {
      return { column, index }
    })
  }
  const column = columns.value[index]
  return column ? [{ column, index }] : []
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

const formatDefinitions = computed(() => {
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
    { label: trans('designer.formatters.accounting'), value: 'accounting' },
    { label: trans('designer.formatters.percentage'), value: 'percentage' },
    { label: trans('designer.fieldTable.formatDateOption'), value: 'date' },
    { label: trans('designer.fieldTable.formatUpperOption'), value: 'upper' },
    { label: trans('designer.fieldTable.formatLowerOption'), value: 'lower' },
  ] satisfies { label: string; value: TableCellFormatType }[]
})

const rowsSchema = computed(() => {
  const path = rowsBinding.value
  return path
    ? findBindingField(store.dataSource.list, path)?.field.children
    : undefined
})

const sampleRowsContext = computed(() => {
  const path = rowsBinding.value
  if (!path) {
    return undefined
  }
  const context = createDataContext(buildSampleInput(store.document.data))
  const rows = resolvePath(context, path)
  if (!Array.isArray(rows) || rows.length === 0) {
    return undefined
  }
  return createChildContext(context, {
    collectionPath: path,
    index: 0,
    item: rows[0],
  })
})

/** 嵌入模式展示当前列的设置；卡片模式一次展开一列。 */
const expandedColumnIndex = ref<null | number>(null)
const activeAdvancedColumn = computed(() => {
  if (props.quick) {
    return undefined
  }
  if (props.embedded) {
    return props.columnIndex
  }
  return expandedColumnIndex.value ?? undefined
})
const columnDisplayView = computed(() => {
  if (props.quick) {
    return 'quick'
  }
  return props.detailPage ? 'picker' : undefined
})

const activeFormat = computed(() => {
  const index = activeAdvancedColumn.value
  if (index === undefined) {
    return undefined
  }
  const column = columns.value[index]
  if (!column) {
    return undefined
  }

  const fieldType = columnFieldType(column, index)
  const options = formatDefinitions.value.filter(({ value }) => {
    return value === 'none' || isFormatterCompatible(value, fieldType)
  })
  const type = column.format?.type ?? 'none'
  const selected = options.some((option) => option.value === type)
    ? type
    : undefined
  const decimalDisplay =
    column.format && selected && isDecimalDisplayFormat(selected)
      ? resolveTableDecimalDisplay(selected, column.format)
      : undefined
  return { decimalDisplay, options, selected }
})

/** 正在为该列选取绑定字段（列索引）；null 表示选择器关闭 */
const pickingColumnIndex = ref<null | number>(null)

const pickingColumnBind = computed(() => {
  if (pickingColumnIndex.value === null) {
    return ''
  }
  return columns.value[pickingColumnIndex.value]?.bind ?? ''
})

const sumTargets = computed(() => {
  if (props.tableMode !== 'summary') {
    return []
  }
  return columns.value.flatMap((column, index) => {
    if (
      column.rowNumber ||
      summary.value.columns[index]?.type === 'sum' ||
      columnFieldType(column, index) !== 'number'
    ) {
      return []
    }
    return [index]
  })
})
const canClearSummary = computed(() => {
  return Object.values(summary.value.columns).some((entry) => {
    return (
      entry.type !== 'none' ||
      entry.text !== undefined ||
      entry.precision !== undefined
    )
  })
})

function toggleAdvanced(index: number): void {
  expandedColumnIndex.value =
    activeAdvancedColumn.value === index ? null : index
}

function columnFieldType(
  column: TableColumn,
  index: number,
): SchemaFieldType | undefined {
  if (column.rowNumber) {
    return 'number'
  }
  const path = rowsBinding.value
  if (!path) {
    return staticColumnType(index)
  }

  const sources = store.dataSource.list
  const bind = columnBinding(column)
  if (!bind) {
    return undefined
  }
  if (bind === '$index' || bind === '$rowNumber') {
    return 'number'
  }
  const declaredType =
    findBindingField(sources, bind, path)?.field.type ??
    findBindingField(sources, bind)?.field.type
  if (declaredType) {
    return declaredType
  }

  const context = sampleRowsContext.value
  const value = context ? resolvePath(context, bind) : undefined
  return value == null ? undefined : inferSourceSchema(value).type
}

/** 返回列当前使用的行字段，包含按列名推断的绑定。 */
function columnBinding(column: TableColumn): string | undefined {
  if (column.rowNumber) {
    return '$rowNumber'
  }
  if (rowsBinding.value) {
    return (
      column.bind?.trim() || guessImplicitBinding(column.title) || undefined
    )
  }
  return undefined
}

function guessImplicitBinding(title: string): string {
  const item = sampleRowsContext.value?.loops.at(-1)?.item
  const sampleBinding = guessColumnBind(title, item)
  if (sampleBinding) {
    return sampleBinding
  }
  const fields = rowsSchema.value ?? []
  const schemaRow = Object.fromEntries(fields.map(({ name }) => [name, null]))
  return guessColumnBind(title, schemaRow)
}

function staticColumnType(index: number): SchemaFieldType {
  let type: SchemaFieldType | undefined
  for (const row of draft.value.rows) {
    const value = row[index]?.trim()
    if (!value) {
      continue
    }
    const valueType = Number.isFinite(Number(value))
      ? 'number'
      : inferSourceSchema(value).type
    if (valueType === 'string' || (type && type !== valueType)) {
      return 'string'
    }
    type = valueType
  }
  return type ?? 'string'
}

function setColumnFormat(column: TableColumn, value: unknown): void {
  const option = activeFormat.value?.options.find(
    (option) => option.value === value,
  )
  if (option) {
    ensureColumnFormat(column).type = option.value
    commit()
  }
}

function updateColumnDecimalDisplay(
  column: TableColumn,
  value: DecimalDisplayOptions,
): void {
  const format = ensureColumnFormat(column)
  delete format.digits
  Object.assign(format, value)
  commit()
}

function ensureColumnFormat(
  column: TableColumn,
): NonNullable<TableColumn['format']> {
  if (!column.format) {
    column.format = { type: 'none' }
  }
  return column.format
}

function updateBodyStyle(column: TableColumn, value: unknown): void {
  if (value === undefined) {
    delete column.bodyStyle
  } else {
    column.bodyStyle = value as TableColumn['bodyStyle']
  }
}

/**
 * 基于当前草稿更新一列的汇总配置，并按交互需要提交。
 * @param index - 表格列索引。
 * @param update - 返回新的列配置，返回 undefined 时跳过更新。
 * @param commitImmediately - 更新后是否立即提交草稿。
 * @example updateSummaryColumn(0, () => { return { type: 'sum' } }, true)
 */
function updateSummaryColumn(
  index: number,
  update: (
    entry: TableSummary['columns'][number] | undefined,
  ) => TableSummary['columns'][number] | undefined,
  commitImmediately: boolean,
): void {
  const entry = update(summary.value.columns[index])
  if (!entry) {
    return
  }
  summary.value.columns[index] = entry
  if (commitImmediately) {
    commit()
  }
}

/** 批量修改汇总列；每次操作只提交一条历史。 */
function sumNumericColumns(): void {
  if (!sumTargets.value.length) {
    return
  }
  const entries: TableSummary['columns'] = { ...summary.value.columns }
  for (const index of sumTargets.value) {
    entries[index] = { ...entries[index], type: 'sum' }
  }
  summary.value.columns = entries
  commit()
}

function clearSummaryColumns(): void {
  if (!canClearSummary.value) {
    return
  }
  // 清空规则时保留汇总单元格已有的独立样式。
  const entries: TableSummary['columns'] = {}
  for (const [index, entry] of Object.entries(summary.value.columns)) {
    if (entry.style) {
      entries[index] = { style: entry.style, type: 'none' }
    }
  }
  summary.value.columns = entries
  commit()
}

function submitDraft(value: Record<string, unknown>): void {
  emit('update:propsObject', value)
  emit('commit')
}

function columnWidthSuffix(column: TableColumn): string | undefined {
  if (column.widthMode === 'percent') {
    return trans('designer.fieldTable.widthUnit')
  }
  if (column.widthMode === 'fixed') {
    return trans('elements.tableElement.distanceUnit')
  }
  return undefined
}

function removeColumnEntry(index: number): void {
  if (removeColumn(index) && expandedColumnIndex.value === index) {
    expandedColumnIndex.value = null
  }
}

function openColumnBinding(index: number): void {
  if (!rowsBinding.value || columns.value[index]?.rowNumber) {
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
  if (!column || column.rowNumber) {
    return
  }
  column.bind = path
  commit()
}
</script>

<template>
  <div
    data-test-part="field-table"
    class="flex flex-col gap-2 w-full min-w-0"
    :class="bem('field-table')"
  >
    <DefineRowNumber v-slot="{ column }">
      <designer-field
        data-part="column-row-number"
        :stacked="quick || !embedded"
        :label="trans('designer.fieldTable.rowNumberLabel')"
      >
        <field-boolean v-model="column.rowNumber" @commit="commit" />
      </designer-field>
    </DefineRowNumber>
    <!-- ============================== 列定义 ============================== -->
    <template v-if="tableMode === 'columns'">
      <div
        v-for="{ column, index } in columnEntries"
        :key="index"
        data-test-part="field-table__entry"
        :data-sortable="!quick"
        data-component="field-table__entry"
        :data-embedded="embedded"
        :data-detail-page="detailPage"
        :data-quick="quick"
        :data-drop="Boolean(columnDrag.position(index))"
        :data-dragging="dragColumnIndex === index"
        class="relative border border-edge rounded-[var(--td-radius-default)] p-2 pl-6"
        :class="[
          bem('field-table__entry'),
          bem('field-table__entry--sortable'),
          {
            [bem('field-table__entry--embedded')]: embedded,
            'field-table__entry--wide': layout === 'wide',
            [bem('field-table__entry--drop')]: Boolean(
              columnDrag.position(index),
            ),
            [bem('field-table__entry--dragging')]: dragColumnIndex === index,
          },
        ]"
        :draggable="!embedded"
        @dragstart="columnDrag.start(index)"
        @dragover="columnDrag.over($event, index)"
        @dragleave="columnDrag.leave($event, index)"
        @drop="columnDrag.drop(index)"
        @dragend="columnDrag.end"
      >
        <span
          v-if="!embedded"
          class="absolute left-1.5 inline-flex text-ink-dim cursor-grab [top:50%] [transform:translateY(-50%)]"
          :class="bem('field-table__grip')"
          :title="trans('designer.fieldTable.dragColumnTitle')"
        >
          <icon name="drag" class="h-3.5 w-3.5" />
        </span>
        <div
          data-component="field-table__configuration"
          :class="[
            bem('field-table__configuration'),
            quick
              ? 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,11.25rem),1fr))] items-start gap-x-3 gap-y-2 [&_[data-component=designer-field]]:m-0 [&_[data-component=designer-field]]:min-w-0'
              : 'flex flex-col gap-3',
          ]"
        >
          <div
            v-if="!detailPage && !quick"
            class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
            :class="bem('field-table__entry-head')"
          >
            <span class="text-xs font-semibold text-ink">
              {{
                trans('designer.tableStructure.columnLabel', {
                  number: index + 1,
                })
              }}
            </span>
            <div v-if="!widthOnly" class="flex flex-wrap items-center gap-1">
              <t-button
                v-if="!embedded"
                size="small"
                variant="outline"
                :aria-expanded="activeAdvancedColumn === index"
                @click="toggleAdvanced(index)"
              >
                <template #icon>
                  <icon name="sliders" class="h-3.5 w-3.5" />
                </template>
                {{ trans('designer.tableStructure.advancedColumn') }}
                <icon
                  :name="
                    activeAdvancedColumn === index
                      ? 'chevron-down'
                      : 'chevron-right'
                  "
                  class="ml-1 h-3 w-3"
                />
              </t-button>
              <slot
                v-if="embedded && columnIndex === index"
                name="column-actions"
              />
              <t-button
                v-if="!embedded"
                size="small"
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
          </div>
          <ReuseRowNumber v-if="quick && !widthOnly" :column="column" />
          <component
            :is="detailPage ? FormBlock : 'div'"
            v-if="
              !embedded ||
              detailPage ||
              !widthOnly ||
              (rowsBinding && !column.rowNumber)
            "
            :class="quick && 'contents'"
            :variant="detailPage ? 'card' : undefined"
            :title="
              detailPage
                ? trans('designer.tableStructure.columnData')
                : undefined
            "
          >
            <template v-if="detailPage" #actions>
              <span class="text-xs font-normal text-ink-dim">
                {{
                  trans('designer.tableStructure.columnLabel', {
                    number: index + 1,
                  })
                }}
              </span>
              <slot name="column-actions" />
            </template>
            <div
              data-component="field-table__entry-body"
              data-table-entry-body
              :class="[
                bem('field-table__entry-body'),
                quick ? 'contents' : 'grid',
                {
                  'field-table__entry-body--bound':
                    rowsBinding && !column.rowNumber && !widthOnly,
                  'field-table__entry-body--compact':
                    (!rowsBinding || column.rowNumber) && !widthOnly,
                },
              ]"
            >
              <designer-field
                v-if="!embedded || detailPage || quick"
                data-part="field-table__column-title"
                :class="[
                  bem('field-table__column-title'),
                  !quick && 'col-span-full',
                ]"
                control-width="text"
                :stacked="quick || !embedded"
                :label="trans('designer.fieldTable.columnTitleLabel')"
              >
                <variable-text-field
                  v-model="column.title"
                  compact
                  multiline
                  :placeholder="
                    trans('designer.fieldTable.columnTitlePlaceholder')
                  "
                  @commit="commit"
                />
              </designer-field>
              <ReuseRowNumber v-if="!widthOnly && !quick" :column="column" />
              <designer-field
                v-if="rowsBinding && !column.rowNumber"
                data-part="column-binding"
                control-width="text"
                :stacked="quick || !embedded"
                :label="trans('designer.fieldTable.bindingPlaceholder')"
              >
                <split-text-input
                  v-model="column.bind"
                  :aria-label="trans('designer.fieldTable.bindingPlaceholder')"
                  :readonly="widthOnly"
                  :spellcheck="false"
                  @blur="!widthOnly && commit()"
                >
                  <template v-if="!widthOnly" #append>
                    <binding-field-trigger
                      :active="Boolean(column.bind)"
                      :expanded="pickingColumnIndex === index"
                      :label="trans('designer.fieldTable.pickFieldButtonTitle')"
                      :title="trans('designer.fieldTable.pickFieldButtonTitle')"
                      @click="openColumnBinding(index)"
                    />
                  </template>
                </split-text-input>
              </designer-field>
            </div>
          </component>
          <component
            :is="detailPage ? FormBlock : 'div'"
            :class="quick && 'contents'"
            :variant="detailPage ? 'card' : undefined"
            :title="
              detailPage
                ? trans('designer.tableStructure.columnLayout')
                : undefined
            "
          >
            <div
              data-component="field-table__settings-grid"
              :class="quick ? 'contents' : 'grid'"
            >
              <designer-field
                data-part="field-table__width-field"
                :class="[
                  bem('field-table__width-field'),
                  !quick && 'col-span-full',
                ]"
                :stacked="quick || !embedded"
                :label="
                  trans(
                    quick
                      ? 'designer.fieldTable.columnWidthLabel'
                      : 'designer.fieldTable.widthModeTitle',
                  )
                "
              >
                <div
                  data-component="field-table__width"
                  data-test-part="field-table__width"
                  :data-quick="quick"
                  class="grid items-center gap-2 min-w-0"
                  :class="[
                    bem('field-table__width'),
                    quick && 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]',
                  ]"
                >
                  <t-select
                    data-component="field-table__width-mode"
                    :model-value="column.widthMode ?? 'weight'"
                    :popup-props="popupProps"
                    :options="widthModeOptions"
                    class="min-w-0 w-full"
                    :class="bem('field-table__width-mode')"
                    @popup-visible-change="onVisibleChange"
                    @update:model-value="
                      (value: unknown) => {
                        column.widthMode = String(
                          value,
                        ) as TableColumn['widthMode']
                        commit()
                      }
                    "
                  />
                  <validated-number-field
                    v-model="column.width"
                    class="min-w-0"
                    compact
                    theme="normal"
                    :min="0.2"
                    :step="0.1"
                    :suffix="columnWidthSuffix(column)"
                    @blur="commit"
                  />
                </div>
              </designer-field>
            </div>
            <div
              v-if="
                !widthOnly && activeAdvancedColumn === index && activeFormat
              "
              data-component="field-table__settings-grid"
              class="grid"
              :class="bem('field-table__settings-grid')"
            >
              <designer-field
                :stacked="!embedded"
                :label="trans('designer.fieldTable.minWidthTitle')"
              >
                <validated-number-field
                  data-control-width="short"
                  :model-value="column.minWidthMm ?? 0"
                  theme="normal"
                  :min="0"
                  :max="200"
                  :step="1"
                  :suffix="trans('elements.tableElement.distanceUnit')"
                  @update:model-value="
                    (value: unknown) => {
                      column.minWidthMm = Number(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
              <designer-field
                :stacked="!embedded"
                :label="trans('designer.fieldTable.maxWidthTitle')"
              >
                <validated-number-field
                  data-control-width="short"
                  :model-value="column.maxWidthMm ?? 0"
                  theme="normal"
                  :min="0"
                  :max="200"
                  :step="1"
                  :suffix="trans('elements.tableElement.distanceUnit')"
                  @update:model-value="
                    (value: unknown) => {
                      column.maxWidthMm = Number(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
            </div>
          </component>
          <component
            :is="detailPage ? FormBlock : 'div'"
            v-if="
              !widthOnly &&
              ((quick && !column.rowNumber) ||
                (activeAdvancedColumn === index && activeFormat))
            "
            :class="quick && 'contents'"
            :variant="detailPage ? 'card' : undefined"
            :title="
              detailPage
                ? trans('designer.tableStructure.contentDisplay')
                : undefined
            "
          >
            <div
              data-component="field-table__advanced"
              :class="[
                bem('field-table__advanced'),
                quick ? 'contents' : 'grid',
              ]"
            >
              <field-table-column-display
                v-if="!column.rowNumber"
                :view="columnDisplayView"
                :display="column.display"
                @open="emit('openMedia')"
                @change="
                  (display) => {
                    column.display = display
                    commit()
                  }
                "
              />
              <designer-field
                v-if="activeFormat && (column.rowNumber || !column.display)"
                :stacked="!embedded"
                data-part="column-format"
                :label="trans('designer.fieldTable.formatTitle')"
              >
                <div
                  class="flex flex-col gap-1"
                  :class="bem('field-table__stack')"
                >
                  <t-select
                    data-control-width="long"
                    :model-value="activeFormat.selected"
                    :placeholder="
                      trans('designer.variableText.reselectFormatter')
                    "
                    :popup-props="popupProps"
                    :options="activeFormat.options"
                    @popup-visible-change="onVisibleChange"
                    @update:model-value="setColumnFormat(column, $event)"
                  />
                  <hint-text v-if="!activeFormat.selected" variant="danger">
                    {{ trans('designer.variableText.incompatibleFormatter') }}
                  </hint-text>
                  <t-input
                    v-else-if="activeFormat.selected === 'date'"
                    data-control-width="long"
                    :model-value="column.format?.pattern ?? 'yyyy-MM-dd'"
                    :spellcheck="false"
                    :placeholder="
                      trans('designer.fieldTable.formatPatternPlaceholder')
                    "
                    @update:model-value="
                      (value: unknown) => {
                        ensureColumnFormat(column).pattern = String(value)
                      }
                    "
                    @blur="commit"
                  />
                </div>
              </designer-field>
              <decimal-display-fields
                v-if="
                  (column.rowNumber || !column.display) &&
                  activeFormat?.decimalDisplay
                "
                :key="`${index}:${activeFormat.selected}`"
                :model-value="activeFormat.decimalDisplay"
                @update:model-value="updateColumnDecimalDisplay(column, $event)"
              />
              <designer-field
                v-if="activeFormat && (column.rowNumber || !column.display)"
                :stacked="!embedded"
                :label="trans('designer.fieldTable.nullTextTitle')"
              >
                <t-input
                  data-control-width="text"
                  :model-value="column.nullText ?? ''"
                  :placeholder="
                    trans('elements.tableElement.nullTextPlaceholder')
                  "
                  @update:model-value="
                    (value: unknown) => {
                      column.nullText = String(value)
                    }
                  "
                  @blur="commit"
                />
              </designer-field>
              <designer-field
                v-if="activeFormat && rowsBinding"
                :stacked="!embedded"
                :label="trans('designer.fieldTable.mergeSameTitle')"
                :help="trans('designer.fieldTable.mergeSameHelp')"
              >
                <t-switch
                  :model-value="column.mergeSame === true"
                  @update:model-value="
                    (value: unknown) => {
                      column.mergeSame = value === true
                      commit()
                    }
                  "
                />
              </designer-field>
            </div>
          </component>
        </div>
        <p v-if="!widthOnly && !detailPage && !quick" class="text-ink-dim mb-2">
          {{ trans('designer.fieldTable.columnStylePriorityHint') }}
        </p>
        <!-- 列详情子页与工作区卡片同构；其余场景沿用分组的内嵌样式。 -->
        <template v-if="detailPage">
          <form-block
            v-if="!widthOnly && draft.headerVisible !== false"
            variant="card"
            :title="trans('designer.fieldTable.headerStyleLabel')"
          >
            <field-table-column-style
              :model-value="column.headerStyle"
              inside-card
              :column="column"
              :table-props="draft"
              kind="header"
              @update:model-value="column.headerStyle = $event ?? undefined"
              @commit="commit"
            />
          </form-block>
          <form-block
            v-if="!widthOnly"
            variant="card"
            :title="trans('designer.fieldTable.bodyStyleLabel')"
            :hint="trans('designer.fieldTable.columnStylePriorityHint')"
          >
            <field-table-column-style
              :model-value="column.bodyStyle"
              inside-card
              :column="column"
              :table-props="draft"
              kind="body"
              @update:model-value="updateBodyStyle(column, $event)"
              @commit="commit"
            />
          </form-block>
        </template>
        <template v-else-if="!quick">
          <field-table-column-style
            v-if="!widthOnly && draft.headerVisible !== false"
            :model-value="column.headerStyle"
            :column="column"
            :table-props="draft"
            kind="header"
            @update:model-value="column.headerStyle = $event ?? undefined"
            @commit="commit"
          />
          <field-table-column-style
            v-if="!widthOnly"
            :model-value="column.bodyStyle"
            :column="column"
            :table-props="draft"
            kind="body"
            @update:model-value="updateBodyStyle(column, $event)"
            @commit="commit"
          />
        </template>
      </div>
      <t-button
        v-if="!embedded"
        block
        variant="outline"
        @click="addNewColumn()"
      >
        <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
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

    <!-- ============================== 汇总列配置 ============================== -->
    <field-table-summary
      v-else
      :summary="summary"
      :columns="columns"
      :column-bindings="columns.map(columnBinding)"
      :can-sum="sumTargets.length > 0"
      :can-clear="canClearSummary"
      @commit="commit"
      @sum-all="sumNumericColumns"
      @clear-all="clearSummaryColumns"
      @update:column="updateSummaryColumn"
    />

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
[data-component='field-table__entry'][data-embedded='true'] {
  padding: 0;
  border: 0;
}
[data-component='field-table__entry'][data-detail-page='true'] {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
[data-component='field-table__entry'][data-embedded='true']:not(
    [data-detail-page='true'],
    [data-quick='true']
  )
  [data-component='field-table__configuration'] {
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
/* 可排序列卡片的拖拽手柄位于左缘。 */
[data-component='field-table__entry'][data-dragging='true'] {
  opacity: 0.5;
}
[data-component='field-table__entry'][data-drop='true'] {
  box-shadow: inset 0 2px 0 var(--td-brand-color);
}
[data-component='field-table__configuration'] {
  container: table-column / inline-size;
}
[data-component='field-table__entry-body'],
[data-component='field-table__settings-grid'],
[data-component='field-table__advanced'] {
  grid-template-columns: minmax(0, 1fr);
  gap: 8px 12px;
}

[data-component='field-table__settings-grid']
  + [data-component='field-table__settings-grid'] {
  margin-block-start: 8px;
}

[data-component='field-table__width']:not([data-quick='true']) {
  grid-template-columns: minmax(0, var(--designer-control-width-medium)) minmax(
      0,
      var(--designer-control-width-short)
    );
}

[data-component='field-table__width'] > .t-form__item {
  margin-right: 0;
}

[data-component='field-table__width-mode'] > :deep(.t-select-input) {
  display: block;
}

[data-component='field-table__entry-body'] > [data-component='designer-field'],
[data-component='field-table__settings-grid']
  > [data-component='designer-field'],
[data-component='field-table__advanced'] > [data-component='designer-field'] {
  margin: 0;
}
@container table-column (max-width: 300px) {
  [data-component='field-table__width']:not([data-quick='true']) {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
