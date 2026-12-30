<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import type { DataSourceField } from '../../../../core/types'
import type { TableProps } from '../../../../elements/table/table-style'

import { BaseDialog } from '../../../../components/base-dialog'
import { flattenSourceFields } from '../../../../core/data-source'
import {
  applyTableColumns,
  planTableColumns,
  tableBindingKey,
} from '../../../../elements/table/table-column-sync'
import { trans } from '../../../../locales/runtime'

/** 同步或追加行数据源字段，仅在确认时提交整批结构。 */
const props = defineProps<{
  changingSource?: boolean
  columnBindings: (string | undefined)[]
  relativeTo: string
  schema: DataSourceField[]
  table: TableProps
  widthMm: number
}>()
const emit = defineEmits<{
  apply: [table: TableProps, firstInserted?: number]
  close: []
}>()
const search = ref('')
const mode = ref('sync')
const append = computed(() => mode.value === 'append')
const keepNumbers = ref(true)
const keepManual = ref(false)
const existing = computed(
  () => new Set(props.columnBindings.map(tableBindingKey)),
)
const fields = computed(() => {
  return flattenSourceFields(props.schema, '', 'scalar').map((field) => {
    return {
      ...field,
      added: existing.value.has(tableBindingKey(field.path)),
    }
  })
})
const selected = reactive(
  new Set(
    fields.value
      .filter((field) => props.changingSource || field.added)
      .map((field) => field.path),
  ),
)
const visibleFields = computed(() => {
  const query = search.value.trim().toLowerCase()
  return fields.value.filter(({ label, path }) =>
    `${label} ${path}`.toLowerCase().includes(query),
  )
})
const available = computed(() =>
  visibleFields.value.filter(({ added }) => !append.value || !added),
)
const checkedCount = computed(
  () => available.value.filter(({ path }) => selected.has(path)).length,
)
const plan = computed(() => {
  const chosen = fields.value
    .filter(({ path }) => selected.has(path))
    .map(({ label, path }) => {
      return { bind: path, title: label }
    })
  return planTableColumns(props.columnBindings, chosen, {
    append: append.value,
    keepManual: keepManual.value,
    keepNumbers: keepNumbers.value,
  })
})
const result = computed(() =>
  applyTableColumns(props.table, props.widthMm, plan.value),
)
const disabled = computed(
  () =>
    !result.value ||
    !fields.value.length ||
    (!props.changingSource && result.value === props.table),
)

function toggle(path: string, checked: boolean): void {
  if (checked) {
    selected.add(path)
  } else {
    selected.delete(path)
  }
}

/** 全选仅影响当前搜索结果，保留其他已选字段。 */
function toggleAll(checked: boolean): void {
  for (const field of available.value) {
    toggle(field.path, checked)
  }
}

function submit(): void {
  if (result.value && !disabled.value) {
    emit(
      'apply',
      result.value,
      plan.value.inserted.length ? plan.value.retained.length : undefined,
    )
  }
}
</script>

<template>
  <base-dialog
    visible
    :title="trans('designer.tableStructure.addFieldsTitle')"
    :width="540"
    :height="550"
    :confirm-btn="{
      content:
        append && plan.inserted.length
          ? trans('designer.tableStructure.addFieldsConfirm', {
              count: plan.inserted.length,
            })
          : trans('designer.tableStructure.confirmColumns'),
      disabled,
    }"
    @close="emit('close')"
    @confirm="submit"
  >
    <div
      class="flex min-h-0 flex-1 flex-col gap-2 text-xs"
      data-component="table-column-picker"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="truncate text-ink-dim" :title="relativeTo">
          {{ trans('designer.tableStructure.rowSource', { path: relativeTo }) }}
        </span>
        <t-button
          v-if="changingSource"
          id="bind-rows-only"
          variant="text"
          size="small"
          @click="emit('apply', table)"
        >
          {{ trans('designer.tableStructure.bindOnly') }}
        </t-button>
      </div>
      <t-radio-group v-model="mode" variant="primary-filled" size="small">
        <t-radio-button value="sync">
          {{ trans('designer.tableStructure.syncColumns') }}
        </t-radio-button>
        <t-radio-button value="append">
          {{ trans('designer.tableStructure.appendColumns') }}
        </t-radio-button>
      </t-radio-group>
      <t-input
        v-model="search"
        clearable
        :aria-label="trans('designer.bindingPicker.searchPlaceholder')"
        :placeholder="trans('designer.bindingPicker.searchPlaceholder')"
      />
      <t-checkbox
        :disabled="!available.length"
        :checked="available.length > 0 && checkedCount === available.length"
        :indeterminate="checkedCount > 0 && checkedCount < available.length"
        @change="toggleAll"
      >
        {{ trans('designer.tableStructure.selectAllFields') }}
      </t-checkbox>
      <div class="min-h-0 flex-1 overflow-auto border-t border-edge">
        <div v-if="!visibleFields.length" class="p-4 text-center text-ink-dim">
          {{
            trans(
              fields.length
                ? 'designer.bindingPicker.noSearchResults'
                : 'designer.dataSourceDialog.noFieldsHint',
            )
          }}
        </div>
        <div
          v-for="field in visibleFields"
          :key="field.path"
          class="flex items-center gap-2 border-b border-edge py-2"
        >
          <t-checkbox
            class="min-w-0 flex-1 break-all"
            :disabled="append && field.added"
            :checked="(append && field.added) || selected.has(field.path)"
            @change="toggle(field.path, $event)"
          >
            {{ field.label }}
            <span class="ml-2 text-ink-dim">{{ field.path }}</span>
          </t-checkbox>
          <span v-if="field.added" class="text-ink-dim">
            {{ trans('designer.tableStructure.alreadyAdded') }}
          </span>
          <span class="text-ink-dim">
            {{ trans(`designer.fieldTree.${field.type}`) }}
          </span>
        </div>
      </div>
      <div v-if="!append" class="flex flex-wrap gap-2">
        <t-checkbox v-if="existing.has('$rowNumber')" v-model="keepNumbers">
          {{ trans('designer.tableStructure.keepNumbers') }}
        </t-checkbox>
        <t-checkbox v-if="existing.has('')" v-model="keepManual">
          {{ trans('designer.tableStructure.keepManual') }}
        </t-checkbox>
      </div>
      <p v-if="!result" role="alert" class="text-danger">
        {{ trans('designer.tableStructure.mergeProtected') }}
      </p>
      <p
        v-else
        aria-live="polite"
        :class="plan.removed ? 'text-warning' : 'text-ink-dim'"
      >
        {{
          trans('designer.tableStructure.planSummary', {
            retained: plan.retained.length,
            inserted: plan.inserted.length,
            removed: plan.removed,
          })
        }}
      </p>
    </div>
  </base-dialog>
</template>
