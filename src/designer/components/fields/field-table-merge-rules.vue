<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import type { TableColumn, TableMergeRule } from '@/elements/shared/table-style'

import { useEditorContext } from '@/designer/context/editor-context'
import FormBlock from '@/designer/ui/form-block.vue'
import HintText from '@/designer/ui/hint-text.vue'
import Icon from '@/designer/ui/icon.vue'
import { normalizeTableMergeRules } from '@/elements/shared/table-style'
import { trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'

const props = defineProps<{
  bindings?: Record<string, string>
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
const mergeFieldInputs = ref<string[]>([])
const expandedRuleIndex = ref<null | number>(null)
const pickingMergeRuleIndex = ref<null | number>(null)
const columns = computed(function () {
  return (props.propsObject.columns as TableColumn[] | undefined) ?? []
})
const rowsBinding = computed(function () {
  return props.bindings?.rows
})

function syncFromProps(): void {
  mergeRules.value = normalizeTableMergeRules(props.propsObject.mergeRules)
  mergeColumnInputs.value = mergeRules.value.map(function (rule) {
    return rule.columns
      .map(function (index) {
        return index + 1
      })
      .join(',')
  })
  mergeFieldInputs.value = mergeRules.value.map(function (rule) {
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
    .map(function (index) {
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
    .map(function (entry) {
      return entry.trim()
    })
    .filter(Boolean)
}

function applyMergeRuleInputs(index: number): void {
  const rule = mergeRules.value[index]
  if (!rule) {
    return
  }
  rule.columns = String(mergeColumnInputs.value[index])
    .split(',')
    .filter(function (entry) {
      return entry.trim() !== ''
    })
    .map(function (entry) {
      return Number(entry.trim()) - 1
    })
    .filter(function (columnIndex) {
      return (
        Number.isInteger(columnIndex) &&
        columnIndex >= 0 &&
        columnIndex < columns.value.length
      )
    })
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
  <form-block
    class="field-table__merge-section"
    :title="trans('elements.tableElement.mergeRulesLabel')"
    :hint="trans('elements.tableElement.mergeRulesHint')"
  >
    <template #actions>
      <t-button variant="outline" size="small" @click="addMergeRule">
        <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
        {{ trans('elements.tableElement.mergeAddLabel') }}
      </t-button>
    </template>
    <div class="field-table__merge-rules">
      <div
        v-for="(rule, ruleIndex) in mergeRules"
        :key="ruleIndex"
        class="field-table__merge-rule"
      >
        <div class="field-table__merge-toolbar">
          <button
            type="button"
            class="field-table__merge-toggle"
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
            <span class="field-table__merge-title">
              {{
                trans('elements.tableElement.mergeRuleTitle', {
                  number: ruleIndex + 1,
                })
              }}
            </span>
            <span class="field-table__merge-summary" :title="ruleSummary(rule)">
              {{ ruleSummary(rule) }}
            </span>
          </button>
          <t-button
            class="field-table__merge-remove"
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
          class="field-table__merge-content"
        >
          <div class="field-table__merge-fields">
            <designer-field
              stacked
              :label="trans('elements.tableElement.mergeColumnsLabel')"
              :help="trans('elements.tableElement.mergeColumnsHelp')"
            >
              <t-input
                v-model="mergeColumnInputs[ruleIndex]"
                :placeholder="
                  trans('elements.tableElement.mergeColumnsPlaceholder')
                "
                @blur="applyMergeRuleInputs(ruleIndex)"
              />
            </designer-field>
            <designer-field
              stacked
              :label="trans('elements.tableElement.mergeFieldsLabel')"
              :help="trans('elements.tableElement.mergeFieldsHelp')"
            >
              <t-input
                v-model="mergeFieldInputs[ruleIndex]"
                :placeholder="
                  trans('elements.tableElement.mergeFieldsPlaceholder')
                "
                @blur="applyMergeRuleInputs(ruleIndex)"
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
  </form-block>
</template>

<style scoped>
.field-table__merge-rules {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  container: merge-rules / inline-size;
}
.field-table__merge-rule {
  min-width: 0;
  border-bottom: 1px solid var(--color-edge);
}
.field-table__merge-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.field-table__merge-toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 36px;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.field-table__merge-toggle:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: -2px;
}
.field-table__merge-title,
.field-table__merge-remove {
  flex-shrink: 0;
}
.field-table__merge-summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-ink-dim);
  font-size: 11px;
}
.field-table__merge-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 0 12px;
}
.field-table__merge-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px 16px;
}
.field-table__merge-fields > .designer-field {
  margin-bottom: 0;
}
@container merge-rules (min-width: 520px) {
  .field-table__merge-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
