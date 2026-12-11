<script setup lang="ts">
import { Decimal } from 'decimal.js'
import { computed, h } from 'vue'

import type {
  TableColumn,
  TableSummary,
} from '../../../../elements/table/table-style'

import PopupLayerTooltip from '../../../../components/popup-layer/popup-layer-tooltip.vue'
import { usePopupLayer } from '../../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { formatValue } from '../../../../core/data-context'
import { DEFAULT_DECIMAL_ROUNDING } from '../../../../core/decimal-value'
import {
  DEFAULT_TABLE_SUMMARY_DIGITS,
  MAX_TABLE_SUMMARY_DIGITS,
} from '../../../../elements/table/table-style'
import { trans } from '../../../../locales/runtime'
import DesignerField from '../../forms/designer-field.vue'
import VariableTextField from '../../variable-text/variable-text-field.vue'

defineProps<{
  columns: TableColumn[]
  summary: TableSummary
}>()

const emit = defineEmits<{
  commit: []
  'update:column': [
    index: number,
    update: (
      entry: TableSummary['columns'][number] | undefined,
    ) => TableSummary['columns'][number] | undefined,
    commit: boolean,
  ]
}>()
const bem = useClassPrefix()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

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

function setSummaryType(index: number, type: string): void {
  emit(
    'update:column',
    index,
    (currentEntry) => {
      const entry: TableSummary['columns'][number] = {
        text: '',
        type: 'none',
        ...currentEntry,
      }
      entry.type = type === 'sum' || type === 'text' ? type : 'none'
      if (entry.type !== 'sum') {
        delete entry.precision
      }
      if (entry.type === 'text' && entry.text === undefined) {
        entry.text = ''
      }
      return entry
    },
    true,
  )
}

function setSummaryDigits(index: number, value: unknown): void {
  if (!summaryDigitsOptions.value.some((option) => option.value === value)) {
    return
  }

  emit(
    'update:column',
    index,
    (currentEntry) => {
      if (currentEntry?.type !== 'sum') {
        return undefined
      }

      const entry = { ...currentEntry }
      if (typeof value === 'number') {
        entry.precision = {
          digits: value,
          rounding: entry.precision?.rounding ?? DEFAULT_DECIMAL_ROUNDING,
        }
      } else {
        delete entry.precision
      }
      return entry
    },
    true,
  )
}

function setSummaryRounding(index: number, value: unknown): void {
  const option = summaryRoundingOptions.value.find(
    (item) => item.value === value,
  )
  if (!option) {
    return
  }

  emit(
    'update:column',
    index,
    (entry) => {
      if (!entry?.precision) {
        return undefined
      }
      return {
        ...entry,
        precision: { ...entry.precision, rounding: option.value },
      }
    },
    true,
  )
}

function setSummaryText(index: number, text: string): void {
  emit(
    'update:column',
    index,
    (entry) => {
      return { type: 'none', ...entry, text }
    },
    false,
  )
}

function commit(): void {
  emit('commit')
}
</script>

<template>
  <div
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
            data-control-width="long"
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
                data-control-width="medium"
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
              data-control-width="long"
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
            compact
            data-control-width="long"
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
</template>

<style scoped>
[data-component='field-table__summary'] {
  container: table-summary / inline-size;
}

[data-component='field-table__summary-fields']
  > [data-component='designer-field'] {
  min-width: 0;
  margin-bottom: 0;
}
@container table-summary (min-width: 480px) {
  [data-component='field-table__summary-fields'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<style>
.t-select-option:has([data-component='field-table__summary-option-label']) {
  padding: 0;
}

.t-select-option:has([data-component='field-table__summary-option-label'])
  > span {
  width: 100%;
  min-height: inherit;
}

[data-component='field-table__summary-option-label'] {
  min-height: inherit;
  padding: 0 var(--td-comp-paddingLR-s);
  box-sizing: border-box;
}

.t-select-option.t-size-l [data-component='field-table__summary-option-label'] {
  padding: 0 var(--td-comp-paddingLR-m);
}
</style>
