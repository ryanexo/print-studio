<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import type {
  TableColumn,
  TableMergeRule,
} from '../../../../elements/table/table-style'

import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { normalizeTableMergeRules } from '../../../../elements/table/table-style'
import { trans } from '../../../../locales/runtime'
import { useEditorContext } from '../../../context/editor-context'
import BindingPicker from '../../binding/binding-picker.vue'
import DesignerField from '../../forms/designer-field.vue'
import { parseNumberDraft, validateNumber } from '../../forms/number-validation'
import FormBlock from '../../ui/form-block.vue'
import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'

const bem = useClassPrefix()
const props = defineProps<{
  bindings?: Record<string, string>
  embedded?: boolean
  propsObject: Record<string, unknown>
}>()
const emit = defineEmits<{
  commit: []
  'update:propsObject': [value: Record<string, unknown>]
}>()
const store = useEditorContext().store()
const ruleId = useId()
const mergeRules = ref<TableMergeRule[]>([])
const mergeColumnInputs = ref<string[]>([])
const mergeColumnErrors = ref<(string | undefined)[]>([])
const mergeFieldInputs = ref<string[]>([])
const expandedRuleIndex = ref<null | number>(null)
const pickingMergeRuleIndex = ref<null | number>(null)
const columns = computed(() => {
  return (props.propsObject.columns as TableColumn[] | undefined) ?? []
})
const rowsBinding = computed(() => {
  return props.bindings?.rows
})

const sectionProps = computed(() => {
  return props.embedded
    ? {}
    : {
        hint: trans('elements.tableElement.mergeRulesHint'),
        title: trans('elements.tableElement.mergeRulesLabel'),
      }
})

function syncFromProps(): void {
  mergeRules.value = normalizeTableMergeRules(props.propsObject.mergeRules)
  mergeColumnInputs.value = mergeRules.value.map(formatMergeColumns)
  mergeFieldInputs.value = mergeRules.value.map((rule) => {
    return (rule.fields ?? []).join(',')
  })
  if (
    expandedRuleIndex.value !== null &&
    expandedRuleIndex.value >= mergeRules.value.length
  ) {
    expandedRuleIndex.value = null
  }
}

function commit(): void {
  emit('update:propsObject', {
    ...props.propsObject,
    mergeRules: mergeRules.value,
  })
  emit('commit')
}

function addMergeRule(): void {
  mergeRules.value.push({ columns: [0], fields: [], type: 'fields' })
  expandedRuleIndex.value = mergeRules.value.length - 1
  commit()
}

function removeMergeRule(index: number): void {
  mergeRules.value.splice(index, 1)
  mergeColumnErrors.value.splice(index, 1)
  if (expandedRuleIndex.value === index) {
    expandedRuleIndex.value = null
  } else if (
    expandedRuleIndex.value !== null &&
    expandedRuleIndex.value > index
  ) {
    expandedRuleIndex.value -= 1
  }
  commit()
}

function toggleMergeRule(index: number): void {
  expandedRuleIndex.value = expandedRuleIndex.value === index ? null : index
}

function ruleSummary(rule: TableMergeRule): string {
  const columnNumbers = rule.columns
    .map((index) => {
      return index + 1
    })
    .join(', ')
  const columnText = columnNumbers
    ? trans('elements.tableElement.mergeRuleColumns', {
        columns: columnNumbers,
      })
    : trans('elements.tableElement.mergeRuleNoColumns')
  const fields =
    rule.fields?.join(', ') || trans('elements.tableElement.mergeRuleSameValue')
  return `${columnText} · ${fields}`
}

function setMergeFields(rule: TableMergeRule, value: unknown): void {
  rule.fields = String(value)
    .split(',')
    .map((entry) => {
      return entry.trim()
    })
    .filter(Boolean)
}

function formatMergeColumns(rule: TableMergeRule): string {
  return rule.columns.map((index) => index + 1).join(',')
}

function applyMergeColumns(index: number): void {
  const rule = mergeRules.value[index]
  if (!rule) {
    return
  }
  const input = (mergeColumnInputs.value[index] ?? '').trim()
  const entries = input ? input.split(',').map(parseNumberDraft) : []
  const message = entries
    .map((value) =>
      validateNumber(value, {
        integer: true,
        max: columns.value.length,
        min: 1,
      }),
    )
    .find(Boolean)
  mergeColumnErrors.value[index] = message
  if (message) {
    mergeColumnInputs.value[index] = formatMergeColumns(rule)
    return
  }

  rule.columns = entries.map((value) => Number(value) - 1)
  commit()
}

function applyMergeFields(index: number): void {
  const rule = mergeRules.value[index]
  if (!rule) {
    return
  }
  setMergeFields(rule, mergeFieldInputs.value[index])
  commit()
}

function openMergeFieldBinding(index: number): void {
  if (!rowsBinding.value) {
    return
  }
  pickingMergeRuleIndex.value = index
}

function closeMergeFieldBinding(): void {
  pickingMergeRuleIndex.value = null
}

function applyMergeFieldBinding(path: string): void {
  const index = pickingMergeRuleIndex.value
  closeMergeFieldBinding()
  if (index === null || !path.trim()) {
    return
  }
  const rule = mergeRules.value[index]
  if (!rule) {
    return
  }
  setMergeFields(rule, mergeFieldInputs.value[index] ?? '')
  rule.fields = [...new Set([...(rule.fields ?? []), path.trim()])]
  mergeFieldInputs.value[index] = rule.fields.join(',')
  commit()
}

watch(() => props.propsObject, syncFromProps, { immediate: true })
</script>

<template>
  <component :is="embedded ? 'div' : FormBlock" v-bind="sectionProps">
    <div class="flex justify-end">
      <t-button variant="outline" size="small" @click="addMergeRule">
        <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
        {{ trans('elements.tableElement.mergeAddLabel') }}
      </t-button>
    </div>
    <div
      data-component="field-table__merge-rules"
      class="flex flex-col gap-2 min-w-0"
      :class="bem('field-table__merge-rules')"
    >
      <div
        v-for="(rule, ruleIndex) in mergeRules"
        :key="ruleIndex"
        data-test-part="field-table__merge-rule"
        class="min-w-0 border-b border-edge"
        :class="bem('field-table__merge-rule')"
      >
        <div
          data-test-part="field-table__merge-toolbar"
          class="flex items-center gap-2 min-w-0"
          :class="bem('field-table__merge-toolbar')"
        >
          <button
            data-component="field-table__merge-toggle"
            type="button"
            class="flex flex-1 items-center gap-2 min-w-0 border-0 bg-transparent text-ink text-left cursor-pointer min-h-9 [padding:6px_0] focus-visible:[outline:2px_solid_var(--td-brand-color)] focus-visible:[outline-offset:-2px]"
            :class="bem('field-table__merge-toggle')"
            :aria-expanded="expandedRuleIndex === ruleIndex"
            :aria-controls="`${ruleId}-${ruleIndex}`"
            @click="toggleMergeRule(ruleIndex)"
          >
            <icon
              :name="
                expandedRuleIndex === ruleIndex
                  ? 'chevron-down'
                  : 'chevron-right'
              "
              class="h-3.5 w-3.5 shrink-0"
            />
            <span
              data-component="field-table__merge-title"
              :class="bem('field-table__merge-title')"
            >
              {{
                trans('elements.tableElement.mergeRuleTitle', {
                  number: ruleIndex + 1,
                })
              }}
            </span>
            <span
              data-test-part="field-table__merge-summary"
              class="min-w-0 overflow-hidden whitespace-nowrap text-ink-dim text-compact text-ellipsis"
              :class="bem('field-table__merge-summary')"
              :title="ruleSummary(rule)"
            >
              {{ ruleSummary(rule) }}
            </span>
          </button>
          <t-button
            data-component="field-table__merge-remove"
            :class="bem('field-table__merge-remove')"
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('elements.tableElement.mergeRemoveLabel')"
            :aria-label="trans('elements.tableElement.mergeRemoveLabel')"
            @click="removeMergeRule(ruleIndex)"
          >
            <template #icon><icon name="trash" class="h-3.5 w-3.5" /></template>
          </t-button>
        </div>
        <div
          v-show="expandedRuleIndex === ruleIndex"
          :id="`${ruleId}-${ruleIndex}`"
          data-test-part="field-table__merge-content"
          class="flex flex-col gap-3 [padding:8px_0_12px]"
          :class="bem('field-table__merge-content')"
        >
          <div
            data-component="field-table__merge-fields"
            class="grid [grid-template-columns:minmax(0,_1fr)] [gap:12px_16px]"
            :class="bem('field-table__merge-fields')"
          >
            <designer-field
              stacked
              :label="trans('elements.tableElement.mergeColumnsLabel')"
              :help="trans('elements.tableElement.mergeColumnsHelp')"
              :status="mergeColumnErrors[ruleIndex] ? 'error' : undefined"
              :tips="mergeColumnErrors[ruleIndex]"
            >
              <t-input
                v-model="mergeColumnInputs[ruleIndex]"
                data-control-width="text"
                :placeholder="
                  trans('elements.tableElement.mergeColumnsPlaceholder')
                "
                @blur="applyMergeColumns(ruleIndex)"
              />
            </designer-field>
            <designer-field
              stacked
              control-width="text"
              :label="trans('elements.tableElement.mergeFieldsLabel')"
              :help="trans('elements.tableElement.mergeFieldsHelp')"
            >
              <t-input
                v-model="mergeFieldInputs[ruleIndex]"
                :placeholder="
                  trans('elements.tableElement.mergeFieldsPlaceholder')
                "
                @blur="applyMergeFields(ruleIndex)"
              />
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
                  :aria-label="
                    trans('designer.fieldTable.pickFieldButtonTitle')
                  "
                  @click="openMergeFieldBinding(ruleIndex)"
                >
                  <template #icon>
                    <icon name="link" class="h-3.5 w-3.5" />
                  </template>
                </t-button>
              </template>
            </designer-field>
          </div>
          <hint-text
            variant="accent"
            :text="trans('elements.tableElement.mergeFieldsWarning')"
          />
        </div>
      </div>
    </div>
    <binding-picker
      v-if="pickingMergeRuleIndex !== null"
      :sources="store.dataSource.list"
      mode="field"
      :relative-to="rowsBinding"
      :title="trans('elements.tableElement.mergeFieldsLabel')"
      @apply="applyMergeFieldBinding"
      @close="closeMergeFieldBinding"
    />
  </component>
</template>

<style scoped>
[data-component='field-table__merge-rules'] {
  container: merge-rules / inline-size;
}

[data-component='field-table__merge-toggle'] {
  font: inherit;
}

[data-component='field-table__merge-title'],
[data-component='field-table__merge-remove'] {
  flex-shrink: 0;
}

[data-component='field-table__merge-fields']
  > [data-component='designer-field'] {
  margin-bottom: 0;
}
@container merge-rules (min-width: 520px) {
  [data-component='field-table__merge-fields'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
