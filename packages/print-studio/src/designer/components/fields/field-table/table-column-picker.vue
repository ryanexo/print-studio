<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import type { DataSourceField } from '../../../../core/types'
import type { TableColumnInput } from '../../../../elements/table/table-structure'

import { BaseDialog } from '../../../../components/base-dialog'
import { splitPath } from '../../../../core/data-context'
import { flattenSourceFields } from '../../../../core/data-source'
import { trans } from '../../../../locales/runtime'

/** 选择当前行数据源的标量字段，按声明顺序一次生成多列。 */
const props = defineProps<{
  columnBindings: (string | undefined)[]
  relativeTo: string
  schema: DataSourceField[]
}>()
const emit = defineEmits<{
  apply: [fields: TableColumnInput[]]
  close: []
}>()
const search = ref('')
const selected = reactive(new Set<string>())
const existing = computed(() => new Set(props.columnBindings.map(bindingKey)))
const fields = computed(() => {
  return flattenSourceFields(props.schema, '', 'scalar').map((field) => {
    return {
      ...field,
      added: existing.value.has(bindingKey(field.path)),
    }
  })
})
const visibleFields = computed(() => {
  const query = search.value.trim().toLowerCase()
  return fields.value.filter(({ label, path }) =>
    `${label} ${path}`.toLowerCase().includes(query),
  )
})
const available = computed(() =>
  visibleFields.value.filter(({ added }) => !added),
)
const checkedCount = computed(
  () => available.value.filter(({ path }) => selected.has(path)).length,
)
const chosen = computed(() =>
  fields.value.filter(({ added, path }) => selected.has(path) && !added),
)

/** 与取值逻辑一致，将 prices.0.value 和 prices[0].value 视为同一字段。 */
function bindingKey(path = ''): string {
  return splitPath(path).join('.')
}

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
  if (chosen.value.length) {
    emit(
      'apply',
      chosen.value.map(({ label, path }) => {
        return { bind: path, title: label }
      }),
    )
  }
}
</script>

<template>
  <base-dialog
    visible
    :title="trans('designer.tableStructure.addFieldsTitle')"
    :width="540"
    :height="490"
    :confirm-btn="{
      content: trans('designer.tableStructure.addFieldsConfirm', {
        count: chosen.length,
      }),
      disabled: !chosen.length,
    }"
    @close="emit('close')"
    @confirm="submit"
  >
    <div
      class="flex min-h-0 flex-1 flex-col gap-2 text-xs"
      data-component="table-column-picker"
    >
      <span class="truncate text-ink-dim" :title="relativeTo">
        {{ trans('designer.tableStructure.rowSource', { path: relativeTo }) }}
      </span>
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
            :disabled="field.added"
            :checked="selected.has(field.path)"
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
    </div>
  </base-dialog>
</template>
