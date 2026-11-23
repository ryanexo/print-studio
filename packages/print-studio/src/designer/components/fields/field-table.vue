<script setup lang="ts">
import { Decimal } from 'decimal.js'
import { computed, h, normalizeClass, ref } from 'vue'

import type { SchemaFieldType } from '@/core/types'
import type {
  TableCellFormatType,
  TableColumn,
  TableSummary,
} from '@/elements/table/table-style'

import PopupLayerTooltip from '@/components/popup-layer/popup-layer-tooltip.vue'
import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { isFormatterCompatible } from '@/core/binding-formatters'
import {
  createChildContext,
  createDataContext,
  formatValue,
  guessColumnBind,
  resolvePath,
} from '@/core/data-context'
import { buildSampleInput, inferSourceSchema } from '@/core/data-source'
import { findBindingField } from '@/core/data-source-path'
import { DEFAULT_DECIMAL_ROUNDING } from '@/core/decimal-value'
import HintText from '@/designer/components/ui/hint-text.vue'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { useInspectorLayout } from '@/designer/context/inspector-layout'
import {
  DEFAULT_TABLE_SUMMARY_DIGITS,
  MAX_TABLE_SUMMARY_DIGITS,
} from '@/elements/table/table-style'
import { trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'
import VariableTextField from '../variable-text/variable-text-field.vue'
import FieldBoolean from './field-boolean.vue'
import FieldTableColumnStyle from './field-table-column-style.vue'
import FieldTableMergeRules from './field-table-merge-rules.vue'
import FieldTableRows from './field-table-rows.vue'
import { useTableColumns } from './use-table-columns'
import { useTableDraft } from './use-table-draft'

const bem = useClassPrefix()
const props = defineProps<{
  /** 节点数据绑定：bindings.rows 为行数据数组路径，列绑定字段相对其解析 */
  bindings?: Record<string, string>
  columnIndex?: number
  embedded?: boolean
  /** 只读输入，编辑副本经 update:propsObject 提交 */
  propsObject: Record<string, unknown>
  showMergeRules?: boolean
  tableMode: 'columns' | 'headers' | 'rows' | 'summary'
  widthOnly?: boolean
}>()

const emit = defineEmits<{
  commit: []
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
  dragColumnIndex,
  dragOverColumnIndex,
  onColumnDragEnd,
  onColumnDragOver,
  onColumnDragStart,
  onColumnDrop,
  removeColumn,
} = useTableColumns({
  createColumn(number) {
    return {
      title: trans('designer.fieldTable.defaultColumnTitle', {
        columnNumber: number,
      }),
      width: 1,
    }
  },
  getProps: () => draft.value,
  onBlocked() {
    store.ui.toast(trans('designer.tableStructure.mergeProtected'))
  },
  write(value) {
    replace(value)
    commit()
  },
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

/** 嵌入模式的更多设置跟随当前列；卡片模式一次展开一列。 */
const expandedColumnIndex = ref<null | number>(null)
const activeAdvancedColumn = computed(() => {
  if (props.embedded && props.columnIndex !== undefined) {
    return props.columnIndex
  }
  return expandedColumnIndex.value ?? undefined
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
  return { options, selected }
})

/** 正在为该列选取绑定字段（列索引）；null 表示选择器关闭 */
const pickingColumnIndex = ref<null | number>(null)

const pickingColumnBind = computed(() => {
  if (pickingColumnIndex.value === null) {
    return ''
  }
  return columns.value[pickingColumnIndex.value]?.bind ?? ''
})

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

const summaryMenuPopupProps = computed(() => {
  return { ...popupProps.value, destroyOnClose: true }
})

const summaryDigitsAutoHint = computed(() => {
  return trans('designer.fieldTable.summaryDigitsAutoHint', {
    digits: DEFAULT_TABLE_SUMMARY_DIGITS,
  })
})

const summaryDigitsOptions = computed(() => [
  createSummaryHintOption(
    'auto',
    trans('designer.fieldTable.summaryDigitsAutoOption'),
    summaryDigitsAutoHint.value,
  ),
  ...Array.from({ length: MAX_TABLE_SUMMARY_DIGITS + 1 }, (_, digits) => {
    return { label: String(digits), value: digits }
  }),
])

const summaryRoundingKeys = [
  'designer.fieldTable.summaryRoundingUpOption',
  'designer.fieldTable.summaryRoundingDownOption',
  'designer.fieldTable.summaryRoundingCeilOption',
  'designer.fieldTable.summaryRoundingFloorOption',
  'designer.fieldTable.summaryRoundingHalfUpOption',
  'designer.fieldTable.summaryRoundingHalfDownOption',
  'designer.fieldTable.summaryRoundingHalfEvenOption',
  'designer.fieldTable.summaryRoundingHalfCeilOption',
  'designer.fieldTable.summaryRoundingHalfFloorOption',
]

const summaryRoundingExample = {
  digits: 1,
  negativeInput: new Decimal('-123456.25'),
  positiveInput: new Decimal('123456.25'),
}

const summaryRoundingOptions = computed(() =>
  ([DEFAULT_DECIMAL_ROUNDING, 1, 0, 2, 3, 5, 6, 7, 8] as const).map((mode) => {
    const { digits, negativeInput, positiveInput } = summaryRoundingExample
    const args = [String(digits)]
    const hint = trans('designer.fieldTable.summaryRoundingExample', {
      digits,
      negative: formatValue(negativeInput, 'number', args, mode),
      negativeInput: negativeInput.toString(),
      positive: formatValue(positiveInput, 'number', args, mode),
      positiveInput: positiveInput.toString(),
    })

    return createSummaryHintOption(mode, trans(summaryRoundingKeys[mode]), hint)
  }),
)

/**
 * 构建带工具提示的汇总设置选项，选中后仍显示普通标签。
 * @param value - 选项值。
 * @param label - 选项及选中值的标签。
 * @param hint - 悬停时展示的说明。
 * @example createSummaryHintOption('auto', '自动', summaryDigitsAutoHint.value)
 */
function createSummaryHintOption<T extends number | string>(
  value: T,
  label: string,
  hint: string,
) {
  return {
    content: () => {
      return h(PopupLayerTooltip, { content: hint }, () => {
        return h(
          'span',
          {
            class: [
              bem('field-table__summary-option-label'),
              'flex w-full items-center',
            ],
            'data-component': 'field-table__summary-option-label',
          },
          label,
        )
      })
    },
    label,
    title: '',
    value,
  }
}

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
  const bind = column.bind?.trim() || guessImplicitBinding(column.title)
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

function summaryEntry(index: number): TableSummary['columns'][string] {
  const key = String(index)
  if (!summary.value.columns[key]) {
    summary.value.columns[key] = { text: '', type: 'none' }
  }
  return summary.value.columns[key]
}

function setSummaryType(index: number, type: string): void {
  const entry = summaryEntry(index)
  entry.type = type === 'sum' || type === 'text' ? type : 'none'
  if (entry.type !== 'sum') {
    delete entry.precision
  }
  if (entry.type === 'text' && entry.text === undefined) {
    entry.text = ''
  }
  commit()
}

function setSummaryDigits(index: number, value: unknown): void {
  const entry = summary.value.columns[String(index)]
  if (
    entry?.type !== 'sum' ||
    !summaryDigitsOptions.value.some((option) => option.value === value)
  ) {
    return
  }

  if (typeof value === 'number') {
    entry.precision = {
      digits: value,
      rounding: entry.precision?.rounding ?? DEFAULT_DECIMAL_ROUNDING,
    }
  } else {
    delete entry.precision
  }
  commit()
}

function setSummaryRounding(index: number, value: unknown): void {
  const precision = summary.value.columns[String(index)]?.precision
  const option = summaryRoundingOptions.value.find(
    (item) => item.value === value,
  )
  if (precision && option) {
    precision.rounding = option.value
    commit()
  }
}

function setSummaryText(index: number, text: string): void {
  summaryEntry(index).text = text
}
</script>

<template>
  <div
    data-test-part="field-table"
    class="flex flex-col gap-2 w-full min-w-0"
    :class="bem('field-table')"
  >
    <!-- ============================== 列定义 ============================== -->
    <template v-if="tableMode === 'columns'">
      <div
        v-for="(column, index) in columns"
        v-show="columnIndex === undefined || columnIndex === index"
        :key="index"
        data-test-part="field-table__entry field-table__entry--sortable"
        :data-component="
          normalizeClass([
            [
              {
                ['field-table__entry--embedded']: embedded,
                ['field-table__entry--drop']:
                  dragOverColumnIndex === index && dragColumnIndex !== index,
                ['field-table__entry--dragging']: dragColumnIndex === index,
              },
            ],
          ])
        "
        class="relative border border-edge rounded-[var(--td-radius-default)] p-2 pl-6"
        :class="[
          bem('field-table__entry'),
          bem('field-table__entry--sortable'),
          {
            [bem('field-table__entry--embedded')]: embedded,
            'field-table__entry--wide': layout === 'wide',
            [bem('field-table__entry--drop')]:
              dragOverColumnIndex === index && dragColumnIndex !== index,
            [bem('field-table__entry--dragging')]: dragColumnIndex === index,
          },
        ]"
        :draggable="!embedded"
        @dragstart="onColumnDragStart(index)"
        @dragover="onColumnDragOver($event, index)"
        @drop="onColumnDrop(index)"
        @dragend="onColumnDragEnd"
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
          class="flex flex-col gap-3"
          :class="bem('field-table__configuration')"
        >
          <div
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
          <div
            data-component="field-table__entry-body"
            class="grid [grid-template-columns:minmax(0,_1fr)]"
            data-table-entry-body
            :class="[
              bem('field-table__entry-body'),
              {
                'field-table__entry-body--bound':
                  rowsBinding && !column.rowNumber && !widthOnly,
                'field-table__entry-body--compact':
                  (!rowsBinding || column.rowNumber) && !widthOnly,
              },
            ]"
          >
            <designer-field
              v-if="!embedded"
              data-component="field-table__column-title"
              :stacked="!embedded"
              :label="trans('designer.fieldTable.columnTitleLabel')"
              :class="bem('field-table__column-title')"
            >
              <variable-text-field
                v-model="column.title"
                :placeholder="
                  trans('designer.fieldTable.columnTitlePlaceholder')
                "
                @commit="commit"
              />
            </designer-field>
            <designer-field
              v-if="!widthOnly"
              :stacked="!embedded"
              :label="trans('designer.fieldTable.rowNumberLabel')"
            >
              <field-boolean v-model="column.rowNumber" @commit="commit" />
            </designer-field>
            <designer-field
              v-if="rowsBinding && !column.rowNumber"
              :stacked="!embedded"
              :label="trans('designer.fieldTable.bindingPlaceholder')"
            >
              <t-input
                v-model="column.bind"
                :readonly="widthOnly"
                :spellcheck="false"
                @blur="!widthOnly && commit()"
              />
              <template #actions>
                <t-button
                  v-if="!widthOnly"
                  variant="text"
                  shape="square"
                  :title="trans('designer.fieldTable.pickFieldButtonTitle')"
                  :aria-label="
                    trans('designer.fieldTable.pickFieldButtonTitle')
                  "
                  @click="openColumnBinding(index)"
                >
                  <icon name="link" class="h-3.5 w-3.5" />
                </t-button>
              </template>
            </designer-field>
            <designer-field
              data-component="field-table__width-field"
              :class="bem('field-table__width-field')"
              :stacked="!embedded"
              :label="trans('designer.fieldTable.widthModeTitle')"
            >
              <div
                data-test-part="field-table__width"
                class="flex items-center gap-2 min-w-0"
                :class="bem('field-table__width')"
              >
                <t-select
                  data-component="field-table__width-mode"
                  :model-value="column.widthMode ?? 'weight'"
                  :popup-props="popupProps"
                  :options="widthModeOptions"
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
                <t-input-number
                  v-model="column.width"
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
            v-if="!widthOnly && activeAdvancedColumn === index && activeFormat"
            data-component="field-table__advanced"
            class="grid"
            :class="bem('field-table__advanced')"
          >
            <div
              data-component="field-table__settings-grid"
              class="grid"
              :class="bem('field-table__settings-grid')"
            >
              <designer-field
                :stacked="!embedded"
                :label="trans('designer.fieldTable.formatTitle')"
              >
                <div
                  class="flex flex-col gap-1"
                  :class="bem('field-table__stack')"
                >
                  <t-select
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
                  <t-input-number
                    v-else-if="
                      activeFormat.selected === 'number' ||
                      activeFormat.selected === 'thousand' ||
                      activeFormat.selected === 'currency'
                    "
                    :model-value="column.format?.digits ?? 2"
                    theme="normal"
                    :min="0"
                    :max="10"
                    :step="1"
                    :placeholder="
                      trans('designer.fieldTable.formatDigitsTitle')
                    "
                    @update:model-value="
                      (value: unknown) => {
                        ensureColumnFormat(column).digits = Number(value)
                      }
                    "
                    @blur="commit"
                  />
                  <t-input
                    v-else-if="activeFormat.selected === 'date'"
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
              <designer-field
                :stacked="!embedded"
                :label="trans('designer.fieldTable.nullTextTitle')"
              >
                <t-input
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
                v-if="rowsBinding"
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
            <div
              data-component="field-table__settings-grid"
              class="grid"
              :class="bem('field-table__settings-grid')"
            >
              <designer-field
                :stacked="!embedded"
                :label="trans('designer.fieldTable.minWidthTitle')"
              >
                <t-input-number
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
                <t-input-number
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
          </div>
        </div>
        <p v-if="!widthOnly" class="text-ink-dim mb-2">
          {{ trans('designer.fieldTable.columnStylePriorityHint') }}
        </p>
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
      </div>
      <t-button v-if="!embedded" block variant="outline" @click="addNewColumn">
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

    <!-- ============================== 默认数据 ============================== -->
    <field-table-rows
      v-else-if="tableMode === 'rows' || tableMode === 'headers'"
      :props-object="propsObject"
      @update:props-object="emit('update:propsObject', $event)"
      @commit="emit('commit')"
    />

    <!-- ============================== 汇总列配置 ============================== -->
    <div
      v-else
      data-component="field-table__summary"
      class="min-w-0"
      :class="bem('field-table__summary')"
    >
      <div
        v-for="(column, index) in columns"
        :key="index"
        data-test-part="field-table__summary-column"
        class="flex flex-col gap-2 min-w-0 border-t border-edge [padding:12px_0]"
        :class="bem('field-table__summary-column')"
      >
        <div
          data-test-part="field-table__summary-title"
          class="text-ink font-semibold wrap-anywhere"
          :class="bem('field-table__summary-title')"
        >
          {{
            column.title || trans('designer.fieldTable.columnTitlePlaceholder')
          }}
        </div>
        <div
          data-component="field-table__summary-fields"
          class="grid [grid-template-columns:minmax(0,_1fr)] [gap:12px_16px]"
          :class="bem('field-table__summary-fields')"
        >
          <designer-field
            stacked
            :label="trans('designer.fieldTable.summaryTypeTitle')"
          >
            <t-select
              :model-value="summary.columns[String(index)]?.type ?? 'none'"
              :popup-props="popupProps"
              :options="summaryTypeOptions"
              @popup-visible-change="onVisibleChange"
              @update:model-value="
                (value: unknown) => {
                  setSummaryType(index, String(value))
                }
              "
            />
          </designer-field>
          <template v-if="summary.columns[String(index)]?.type === 'sum'">
            <designer-field
              stacked
              :label="trans('designer.fieldTable.summaryDigitsTitle')"
            >
              <popup-layer-tooltip
                :content="summaryDigitsAutoHint"
                :disabled="Boolean(summary.columns[String(index)]?.precision)"
              >
                <t-select
                  :model-value="
                    summary.columns[String(index)]?.precision?.digits ?? 'auto'
                  "
                  :popup-props="summaryMenuPopupProps"
                  :options="summaryDigitsOptions"
                  @popup-visible-change="onVisibleChange"
                  @update:model-value="
                    (value: unknown) => setSummaryDigits(index, value)
                  "
                />
              </popup-layer-tooltip>
            </designer-field>
            <designer-field
              v-if="summary.columns[String(index)]?.precision"
              stacked
              :label="trans('designer.fieldTable.summaryRoundingTitle')"
            >
              <t-select
                :model-value="
                  summary.columns[String(index)]?.precision?.rounding ??
                  DEFAULT_DECIMAL_ROUNDING
                "
                :popup-props="summaryMenuPopupProps"
                :options="summaryRoundingOptions"
                @popup-visible-change="onVisibleChange"
                @update:model-value="
                  (value: unknown) => setSummaryRounding(index, value)
                "
              />
            </designer-field>
          </template>
          <designer-field
            v-if="summary.columns[String(index)]?.type === 'text'"
            stacked
            :label="trans('designer.fieldTable.summaryTextTitle')"
          >
            <variable-text-field
              :model-value="summary.columns[String(index)]?.text ?? ''"
              @update:model-value="
                (value: unknown) => {
                  setSummaryText(index, String(value))
                }
              "
              @commit="commit"
            />
          </designer-field>
        </div>
      </div>
    </div>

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
[data-component~='field-table__entry--embedded'] {
  padding: 0;
  border: 0;
}
[data-component~='field-table__entry--embedded']
  [data-component~='field-table__configuration'] {
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
/* 可排序列卡片的拖拽手柄位于左缘。 */
[data-component~='field-table__entry--dragging'] {
  opacity: 0.5;
}
[data-component~='field-table__entry--drop'] {
  box-shadow: inset 0 2px 0 var(--td-brand-color);
}
[data-component~='field-table__configuration'] {
  container: table-column / inline-size;
}
[data-component~='field-table__entry-body'],
[data-component~='field-table__settings-grid'],
[data-component~='field-table__advanced'] {
  grid-template-columns: minmax(0, 1fr);
  gap: 8px 12px;
}

[data-component~='field-table__width-field'] {
  grid-column: 1 / -1;
}

[data-component~='field-table__entry-body']
  > [data-component~='designer-field'],
[data-component~='field-table__settings-grid']
  > [data-component~='designer-field'] {
  margin: 0;
}
[data-component~='field-table__column-title'] {
  grid-column: 1 / -1;
}

[data-component~='field-table__width-mode'] {
  flex-shrink: 0;
  width: 84px;
}
[data-component~='field-table__summary'] {
  container: table-summary / inline-size;
}

[data-component~='field-table__summary-fields']
  > [data-component~='designer-field'] {
  min-width: 0;
  margin-bottom: 0;
}
@container table-summary (min-width: 480px) {
  [data-component~='field-table__summary-fields'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<style>
.t-select-option:has([data-component~='field-table__summary-option-label']) {
  padding: 0;
}

.t-select-option:has([data-component~='field-table__summary-option-label'])
  > span {
  width: 100%;
  min-height: inherit;
}

[data-component~='field-table__summary-option-label'] {
  min-height: inherit;
  padding: 0 var(--td-comp-paddingLR-s);
  box-sizing: border-box;
}

.t-select-option.t-size-l
  [data-component~='field-table__summary-option-label'] {
  padding: 0 var(--td-comp-paddingLR-m);
}
</style>
