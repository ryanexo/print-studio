<script setup lang="ts">
import { Decimal } from 'decimal.js'
import { computed, h, ref } from 'vue'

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
import { useWorkspacePages } from '../../dialogs/workspace-pages'
import FormBlockAction from '../../ui/form-block-action.vue'
import VariableTextField from '../../variable-text/variable-text-field.vue'

const props = defineProps<{
  canClear: boolean
  canSum: boolean
  columnBindings: (string | undefined)[]
  columns: TableColumn[]
  summary: TableSummary
}>()

const emit = defineEmits<{
  'clear-all': []
  commit: []
  'sum-all': []
  'update:column': [
    index: number,
    update: (
      entry: TableSummary['columns'][number] | undefined,
    ) => TableSummary['columns'][number] | undefined,
    commit: boolean,
  ]
}>()
const bem = useClassPrefix()
const pages = useWorkspacePages()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const filter = ref<'all' | 'configured' | 'unconfigured'>('all')
const search = ref('')
const rows = computed(() => {
  return props.columns.map((column, index) => {
    return {
      configured: (props.summary.columns[index]?.type ?? 'none') !== 'none',
      field: props.columnBindings[index],
      index,
      name: column.title || trans('designer.fieldTable.columnTitlePlaceholder'),
    }
  })
})
const configuredCount = computed(
  () => rows.value.filter((row) => row.configured).length,
)
const filters = computed(
  () =>
    [
      {
        id: 'all',
        label: trans('designer.fieldTable.summaryFilterAll', {
          count: rows.value.length,
        }),
      },
      {
        id: 'configured',
        label: trans('designer.fieldTable.summaryFilterConfigured', {
          count: configuredCount.value,
        }),
      },
      {
        id: 'unconfigured',
        label: trans('designer.fieldTable.summaryFilterUnconfigured', {
          count: rows.value.length - configuredCount.value,
        }),
      },
    ] as const,
)
const visibleRows = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return rows.value.filter((row) => {
    const matchesFilter =
      filter.value === 'all' ||
      row.configured === (filter.value === 'configured')
    return (
      matchesFilter &&
      `${row.name} ${row.field ?? ''}`.toLocaleLowerCase().includes(query)
    )
  })
})
const selectedIndex = computed(() => {
  const selection = pages?.selection.value
  return selection?.fieldKey === 'columns'
    ? Number(selection.path[0])
    : undefined
})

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
/** 定位到结构网格中同一列，沿用工作区的字段导航。 */
async function locateColumn(index: number): Promise<void> {
  if (!pages) {
    return
  }
  await pages.openCard('columns')
  pages.destination.value = {
    fieldKey: 'columns',
    path: ['select', String(index)],
  }
}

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
    <form-block-action>
      <div class="flex flex-wrap items-center justify-end gap-1">
        <span
          class="whitespace-nowrap rounded-full bg-accent-soft px-2 text-accent [font:var(--td-font-body-medium)]"
          data-part="summary-count"
        >
          {{
            trans('designer.fieldTable.summaryConfiguredCount', {
              configured: configuredCount,
              total: columns.length,
            })
          }}
        </span>
        <t-button
          v-if="pages"
          size="small"
          variant="text"
          @click="pages.openCard('summary-style')"
        >
          {{ trans('elements.tableElement.summaryStyleSection') }}
        </t-button>
        <t-button
          size="small"
          variant="outline"
          :disabled="!canSum"
          @click="emit('sum-all')"
        >
          {{ trans('designer.fieldTable.summarySumAll') }}
        </t-button>
        <t-button
          size="small"
          variant="outline"
          :disabled="!canClear"
          @click="emit('clear-all')"
        >
          {{ trans('designer.fieldTable.summaryClearAll') }}
        </t-button>
      </div>
    </form-block-action>
    <div
      class="flex flex-wrap items-center justify-between gap-2 border border-edge bg-panel-2 px-2 py-1.5"
      data-part="summary-filters"
    >
      <div class="flex flex-wrap gap-1">
        <t-button
          v-for="option in filters"
          :key="option.id"
          size="small"
          variant="text"
          :theme="filter === option.id ? 'primary' : 'default'"
          :aria-pressed="filter === option.id"
          @click="filter = option.id"
        >
          {{ option.label }}
        </t-button>
      </div>
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div class="w-36">
          <t-input
            v-model="search"
            clearable
            size="small"
            type="search"
            :placeholder="trans('designer.fieldTable.summarySearchColumns')"
            :aria-label="trans('designer.fieldTable.summarySearchColumns')"
          />
        </div>
        <t-checkbox
          :checked="filter === 'configured'"
          @change="filter = $event ? 'configured' : 'all'"
        >
          {{ trans('designer.fieldTable.summaryConfiguredOnly') }}
        </t-checkbox>
      </div>
    </div>
    <div
      class="min-w-0 overflow-x-auto border-x border-edge"
      data-part="summary-scroll"
    >
      <table
        class="w-full min-w-[580px] table-fixed border-separate border-spacing-0 text-left text-xs"
        :aria-label="trans('elements.tableElement.summaryColumnsLabel')"
      >
        <colgroup>
          <col class="w-[22%]" />
          <col class="w-[17%]" />
          <col class="w-[20%]" />
          <col />
        </colgroup>
        <thead class="bg-panel-2 text-ink-dim">
          <tr>
            <th scope="col">
              {{ trans('designer.fieldTable.summaryColumnName') }}
            </th>
            <th scope="col">
              {{ trans('designer.fieldTable.summaryColumnField') }}
            </th>
            <th scope="col">
              {{ trans('designer.fieldTable.summaryTypeTitle') }}
            </th>
            <th scope="col">
              {{ trans('designer.fieldTable.summaryParameters') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!visibleRows.length">
            <td colspan="4" class="text-center text-ink-dim" role="status">
              {{ trans('designer.fieldTable.summaryNoMatches') }}
            </td>
          </tr>
          <tr
            v-for="{ configured, field, index, name } in visibleRows"
            :key="index"
            data-test-part="field-table__summary-column"
            :data-selected="selectedIndex === index || undefined"
            :data-configured="configured"
          >
            <th scope="row">
              <button
                v-if="pages"
                type="button"
                class="flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded border-0 bg-transparent p-0 text-left leading-4 text-inherit hover:text-accent"
                :aria-label="
                  trans('designer.fieldTable.summaryLocateColumn', {
                    name,
                    number: index + 1,
                  })
                "
                @click="locateColumn(index)"
              >
                <span
                  data-part="summary-column-number"
                  class="inline-flex h-4 shrink-0 items-center rounded border border-edge bg-panel px-1 font-mono font-normal"
                >
                  #{{ index + 1 }}
                </span>
                <span
                  data-test-part="field-table__summary-title"
                  class="truncate"
                  :title="name"
                >
                  {{ name }}
                </span>
              </button>
              <span
                v-else
                data-test-part="field-table__summary-title"
                class="block truncate leading-4"
                :title="name"
              >
                {{ name }}
              </span>
            </th>
            <td>
              <span
                data-part="summary-binding"
                class="block truncate font-mono leading-4 text-ink-dim"
                :title="field"
              >
                {{ field || '—' }}
              </span>
            </td>
            <td data-part="summary-method">
              <t-select
                data-control-width="long"
                :input-props="{
                  'aria-label': trans('designer.fieldTable.summaryTypeTitle'),
                }"
                :model-value="summary.columns[index]?.type ?? 'none'"
                :popup-props="popupProps"
                :options="summaryTypeOptions"
                @popup-visible-change="onVisibleChange"
                @update:model-value="
                  (value: unknown) => {
                    setSummaryType(index, String(value))
                  }
                "
              />
            </td>
            <td>
              <div
                data-component="field-table__summary-fields"
                class="flex min-w-0 flex-nowrap items-center gap-2"
              >
                <template v-if="summary.columns[index]?.type === 'sum'">
                  <div data-part="summary-precision" class="w-27 shrink-0">
                    <popup-layer-tooltip
                      :content="summaryDigitsAutoHint"
                      :disabled="Boolean(summary.columns[index]?.precision)"
                    >
                      <t-select
                        data-control-width="medium"
                        :input-props="{
                          'aria-label': trans(
                            'designer.fieldTable.summaryDigitsTitle',
                          ),
                        }"
                        :model-value="
                          summary.columns[index]?.precision?.digits ?? 'auto'
                        "
                        :popup-props="summaryMenuPopupProps"
                        :options="summaryDigitsOptions"
                        @popup-visible-change="onVisibleChange"
                        @update:model-value="
                          (value: unknown) => setSummaryDigits(index, value)
                        "
                      >
                        <template #label>
                          <span
                            class="whitespace-nowrap text-compact leading-none text-ink-dim"
                            aria-hidden="true"
                          >
                            {{
                              trans('designer.fieldTable.summaryDigitsTitle')
                            }}
                          </span>
                        </template>
                      </t-select>
                    </popup-layer-tooltip>
                  </div>
                  <t-select
                    v-if="summary.columns[index]?.precision"
                    data-part="summary-rounding"
                    data-control-width="long"
                    class="min-w-0 flex-1"
                    :input-props="{
                      'aria-label': trans(
                        'designer.fieldTable.summaryRoundingTitle',
                      ),
                    }"
                    :model-value="
                      summary.columns[index]?.precision?.rounding ??
                      DEFAULT_DECIMAL_ROUNDING
                    "
                    :popup-props="summaryMenuPopupProps"
                    :options="summaryRoundingOptions"
                    @popup-visible-change="onVisibleChange"
                    @update:model-value="
                      (value: unknown) => setSummaryRounding(index, value)
                    "
                  >
                    <template #label>
                      <span
                        class="whitespace-nowrap text-compact leading-none text-ink-dim"
                        aria-hidden="true"
                      >
                        {{ trans('designer.fieldTable.summaryRoundingTitle') }}
                      </span>
                    </template>
                  </t-select>
                </template>
                <variable-text-field
                  v-else-if="summary.columns[index]?.type === 'text'"
                  compact
                  data-control-width="long"
                  :aria-label="trans('designer.fieldTable.summaryTextTitle')"
                  :model-value="summary.columns[index]?.text ?? ''"
                  @update:model-value="
                    (value: unknown) => setSummaryText(index, String(value))
                  "
                  @commit="commit"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
[data-part='summary-filters'] :deep(.t-button[aria-pressed='true']) {
  background: var(--color-accent-soft);
}

table :is(th, td) {
  padding: 6px 8px;
  border-bottom: 1px solid var(--color-edge);
}

tbody :is(th, td) {
  vertical-align: middle;
}

tbody tr[data-selected='true'] {
  background: var(--color-accent-soft);
}

tbody tr[data-configured='false']:not([data-selected]) {
  color: var(--color-ink-dim);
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
