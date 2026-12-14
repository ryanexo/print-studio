<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  TableColumn,
  TableMergeRule,
} from '../../../../elements/table/table-style'

import PopupLayerTooltip from '../../../../components/popup-layer/popup-layer-tooltip.vue'
import { usePopupLayer } from '../../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { normalizeTableMergeRules } from '../../../../elements/table/table-style'
import { trans } from '../../../../locales/runtime'
import { useEditorContext } from '../../../context/editor-context'
import BindingFieldTrigger from '../../binding/binding-field-trigger.vue'
import BindingPicker from '../../binding/binding-picker.vue'
import DesignerField from '../../forms/designer-field.vue'
import SplitTextInput from '../../forms/split-text-input.vue'
import FormBlockAction from '../../ui/form-block-action.vue'
import FormBlock from '../../ui/form-block.vue'
import Icon from '../../ui/icon.vue'
import SectionDisclosure from '../../ui/section-disclosure.vue'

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
const mergeRules = ref<TableMergeRule[]>([])
const mergeFieldInputs = ref<string[]>([])
const expandedRuleIndex = ref<null | number>(null)
const groupModeIndex = ref<null | number>(null)
const pickingMergeRuleIndex = ref<null | number>(null)
const columns = computed(() => {
  return (props.propsObject.columns as TableColumn[] | undefined) ?? []
})
const columnOptions = computed(() => {
  return columns.value.map((column, index) => {
    return {
      label: trans('elements.tableElement.mergeNamedColumn', {
        name:
          column.title || trans('designer.fieldTable.columnTitlePlaceholder'),
        number: index + 1,
      }),
      value: index,
    }
  })
})
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const helpLayer = usePopupLayer()
const rowsBinding = computed(() => {
  return props.bindings?.rows
})

const mergeBindingHint = computed(() => {
  return trans(
    rowsBinding.value
      ? 'designer.fieldTable.pickFieldButtonTitle'
      : 'designer.fieldTable.bindRowsFirstTitle',
  )
})

const sectionProps = computed(() => {
  return props.embedded
    ? {}
    : {
        title: trans('elements.tableElement.mergeRulesLabel'),
      }
})

function syncFromProps(): void {
  mergeRules.value = normalizeTableMergeRules(props.propsObject.mergeRules)
  if (
    expandedRuleIndex.value !== null &&
    expandedRuleIndex.value >= mergeRules.value.length
  ) {
    expandedRuleIndex.value = null
    groupModeIndex.value = null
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
  const used = new Set(mergeRules.value.flatMap((rule) => rule.columns))
  const suggested =
    columnOptions.value.find((option) => !used.has(option.value)) ??
    columnOptions.value[0]
  mergeRules.value.push({
    columns: suggested ? [suggested.value] : [],
    fields: [],
    type: 'fields',
  })
  groupModeIndex.value = null
  expandedRuleIndex.value = mergeRules.value.length - 1
  commit()
}

function removeMergeRule(index: number): void {
  mergeRules.value.splice(index, 1)
  mergeFieldInputs.value.splice(index, 1)
  for (const active of [expandedRuleIndex, groupModeIndex]) {
    if (active.value === index) {
      active.value = null
    } else if (active.value !== null && active.value > index) {
      active.value -= 1
    }
  }
  commit()
}

/** 调整规则求值顺序，同时保持当前规则的编辑状态。 */
function moveMergeRule(index: number, delta: -1 | 1): void {
  const target = index + delta
  if (!mergeRules.value[index] || !mergeRules.value[target]) {
    return
  }
  const rule = mergeRules.value[index]
  mergeRules.value[index] = mergeRules.value[target]
  mergeRules.value[target] = rule
  for (const active of [expandedRuleIndex, groupModeIndex]) {
    if (active.value === index) {
      active.value = target
    } else if (active.value === target) {
      active.value = index
    }
  }
  commit()
}

function setMergeRuleOpen(index: number, open: boolean): void {
  if (open) {
    expandedRuleIndex.value = index
  } else if (expandedRuleIndex.value === index) {
    expandedRuleIndex.value = null
  }
  groupModeIndex.value = null
}

function ruleColumns(rule: TableMergeRule): string {
  return (
    rule.columns
      .map(
        (index) =>
          columnOptions.value[index]?.label ??
          trans('elements.tableElement.mergeRuleColumns', {
            columns: index + 1,
          }),
      )
      .join('、') || trans('elements.tableElement.mergeRuleNoColumns')
  )
}

function isGrouped(rule: TableMergeRule, index: number): boolean {
  return groupModeIndex.value === index || Boolean(rule.fields?.length)
}

/** 分组模式在添加字段后生效，空字段列表仍使用各列自身值。 */
function setMergeMode(index: number, group: boolean): void {
  groupModeIndex.value = group ? index : null
  if (!group) {
    mergeFieldInputs.value[index] = ''
    setMergeFields(index, [])
  }
}

function setMergeFields(index: number, paths: string[]): void {
  const rule = mergeRules.value[index]
  if (!rule) {
    return
  }
  const fields = [...new Set(paths.map((path) => path.trim()).filter(Boolean))]
  if (
    fields.length === rule.fields?.length &&
    fields.every((field, i) => field === rule.fields?.[i])
  ) {
    return
  }
  rule.fields = fields
  commit()
}

function applyMergeColumns(index: number, value: unknown): void {
  const rule = mergeRules.value[index]
  if (
    !rule ||
    !Array.isArray(value) ||
    !value.every((col) => typeof col === 'number' && columnOptions.value[col])
  ) {
    return
  }
  rule.columns = [...new Set<number>(value)]
  commit()
}

function applyMergeFields(index: number): void {
  const input = mergeFieldInputs.value[index]?.trim()
  if (!input) {
    return
  }
  mergeFieldInputs.value[index] = ''
  setMergeFields(index, [
    ...(mergeRules.value[index]?.fields ?? []),
    ...input.split(','),
  ])
}

function removeMergeField(index: number, path: string): void {
  groupModeIndex.value = index
  setMergeFields(
    index,
    (mergeRules.value[index]?.fields ?? []).filter((field) => field !== path),
  )
}

function onMergeFieldEnter(index: number, context: { e: KeyboardEvent }): void {
  context.e.preventDefault()
  context.e.stopPropagation()
  applyMergeFields(index)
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
  setMergeFields(index, [...(rule.fields ?? []), path])
}

watch(() => props.propsObject, syncFromProps, { immediate: true })
</script>

<template>
  <component :is="embedded ? 'div' : FormBlock" v-bind="sectionProps">
    <form-block-action>
      <t-popup
        v-bind="helpLayer.popupProps.value"
        trigger="click"
        placement="bottom-right"
      >
        <t-button variant="text" size="small">
          <template #icon><icon name="help" class="size-3.5" /></template>
          {{ trans('elements.tableElement.mergeHelpLabel') }}
        </t-button>
        <template #content>
          <div
            class="max-w-[min(310px,75vw)] space-y-2 px-1 py-1 text-xs text-ink-dim"
          >
            <p>{{ trans('elements.tableElement.mergeRulesHint') }}</p>
            <p>{{ trans('elements.tableElement.mergeFieldsWarning') }}</p>
          </div>
        </template>
      </t-popup>
      <t-button
        variant="outline"
        theme="primary"
        size="small"
        @click="addMergeRule"
      >
        <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
        {{ trans('elements.tableElement.mergeAddLabel') }}
      </t-button>
    </form-block-action>
    <div
      v-if="!mergeRules.length"
      data-part="merge-rules-empty"
      class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded border border-dashed border-edge bg-panel-2 px-2 py-2 text-xs text-ink-dim"
    >
      {{ trans('elements.tableElement.mergeEmpty') }}
      <t-button
        variant="text"
        theme="primary"
        size="small"
        @click="addMergeRule"
      >
        {{ trans('elements.tableElement.mergeAddFirst') }}
      </t-button>
    </div>
    <div
      v-if="mergeRules.length"
      data-component="field-table__merge-rules"
      class="flex flex-col gap-2 min-w-0"
      :class="bem('field-table__merge-rules')"
    >
      <section-disclosure
        v-for="(rule, ruleIndex) in mergeRules"
        :key="ruleIndex"
        data-test-part="field-table__merge-rule"
        :class="bem('field-table__merge-rule')"
        :open="expandedRuleIndex === ruleIndex"
        :title="
          trans('elements.tableElement.mergeRuleTitle', {
            number: ruleIndex + 1,
          })
        "
        class="rounded border border-edge"
        @update:open="setMergeRuleOpen(ruleIndex, $event)"
      >
        <template #summary>
          <span class="flex min-w-0 items-center gap-1.5">
            <span
              class="truncate rounded border border-edge bg-panel px-1.5"
              :title="ruleColumns(rule)"
            >
              {{ ruleColumns(rule) }}
            </span>
            <span
              class="truncate rounded px-1.5"
              :class="
                rule.fields?.length
                  ? 'bg-accent-soft text-accent'
                  : 'bg-panel-3'
              "
              :title="rule.fields?.join('、')"
            >
              {{
                rule.fields?.length
                  ? trans('elements.tableElement.mergeGroupedBadge', {
                      fields: rule.fields.join('、'),
                    })
                  : trans('elements.tableElement.mergeRuleSameValue')
              }}
            </span>
          </span>
        </template>
        <template #actions>
          <t-button
            size="small"
            variant="text"
            shape="square"
            :disabled="ruleIndex === 0"
            :title="trans('elements.tableElement.mergeMoveUp')"
            :aria-label="trans('elements.tableElement.mergeMoveUp')"
            @click="moveMergeRule(ruleIndex, -1)"
          >
            <template #icon>
              <icon name="arrow-right" class="size-3.5 -rotate-90" />
            </template>
          </t-button>
          <t-button
            size="small"
            variant="text"
            shape="square"
            :disabled="ruleIndex === mergeRules.length - 1"
            :title="trans('elements.tableElement.mergeMoveDown')"
            :aria-label="trans('elements.tableElement.mergeMoveDown')"
            @click="moveMergeRule(ruleIndex, 1)"
          >
            <template #icon>
              <icon name="arrow-right" class="size-3.5 rotate-90" />
            </template>
          </t-button>
          <t-button
            size="small"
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
        </template>
        <div
          data-component="field-table__merge-fields"
          class="grid grid-cols-1 items-start gap-3 px-2 pb-2"
          :class="bem('field-table__merge-fields')"
        >
          <designer-field
            stacked
            :label="trans('elements.tableElement.mergeColumnsLabel')"
          >
            <t-select
              multiple
              filterable
              :model-value="rule.columns"
              :options="columnOptions"
              :popup-props="popupProps"
              :tag-props="{ theme: 'primary', variant: 'light-outline' }"
              :placeholder="trans('elements.tableElement.mergePickColumns')"
              :input-props="{
                'aria-label': trans('elements.tableElement.mergeColumnsLabel'),
              }"
              @popup-visible-change="onVisibleChange"
              @update:model-value="applyMergeColumns(ruleIndex, $event)"
            />
          </designer-field>
          <div class="flex min-w-0 flex-col gap-2">
            <designer-field
              stacked
              :label="trans('elements.tableElement.mergeMode')"
            >
              <div
                class="grid w-full grid-cols-2 gap-1 rounded border border-edge bg-panel-2 p-0.5"
                role="group"
                :aria-label="trans('elements.tableElement.mergeMode')"
              >
                <t-button
                  size="small"
                  :variant="isGrouped(rule, ruleIndex) ? 'text' : 'outline'"
                  :theme="isGrouped(rule, ruleIndex) ? 'default' : 'primary'"
                  :aria-pressed="!isGrouped(rule, ruleIndex)"
                  @click="setMergeMode(ruleIndex, false)"
                >
                  {{ trans('elements.tableElement.mergeRuleSameValue') }}
                </t-button>
                <t-button
                  size="small"
                  :variant="isGrouped(rule, ruleIndex) ? 'outline' : 'text'"
                  :theme="isGrouped(rule, ruleIndex) ? 'primary' : 'default'"
                  :aria-pressed="isGrouped(rule, ruleIndex)"
                  @click="setMergeMode(ruleIndex, true)"
                >
                  {{ trans('elements.tableElement.mergeGroupMode') }}
                </t-button>
              </div>
            </designer-field>
            <template v-if="isGrouped(rule, ruleIndex)">
              <div
                v-if="rule.fields?.length"
                class="flex flex-wrap gap-1"
                data-part="merge-field-tags"
              >
                <t-tag
                  v-for="field in rule.fields"
                  :key="field"
                  closable
                  variant="light-outline"
                  :title="field"
                  @close="removeMergeField(ruleIndex, field)"
                >
                  {{ field }}
                </t-tag>
              </div>
              <designer-field
                stacked
                :label="trans('elements.tableElement.mergeFieldsLabel')"
              >
                <split-text-input
                  v-model="mergeFieldInputs[ruleIndex]"
                  :aria-label="trans('elements.tableElement.mergeFieldsLabel')"
                  :placeholder="
                    trans('elements.tableElement.mergeFieldsPlaceholder')
                  "
                  @blur="applyMergeFields(ruleIndex)"
                  @enter="
                    (_value, context) => onMergeFieldEnter(ruleIndex, context)
                  "
                >
                  <template #append>
                    <popup-layer-tooltip :content="mergeBindingHint" :delay="0">
                      <span
                        data-part="field-table__merge-binding-trigger"
                        class="inline-flex size-full"
                      >
                        <binding-field-trigger
                          :class="{ 'pointer-events-none': !rowsBinding }"
                          :disabled="!rowsBinding"
                          :aria-description="
                            rowsBinding ? undefined : mergeBindingHint
                          "
                          :expanded="pickingMergeRuleIndex === ruleIndex"
                          :label="
                            trans('designer.fieldTable.pickFieldButtonTitle')
                          "
                          @click="openMergeFieldBinding(ruleIndex)"
                        />
                      </span>
                    </popup-layer-tooltip>
                  </template>
                </split-text-input>
              </designer-field>
              <p
                class="rounded border border-edge bg-panel-2 px-2 py-1 text-compact text-ink-dim"
              >
                {{ trans('elements.tableElement.mergeFieldsHelp') }}
              </p>
            </template>
            <p
              v-else
              class="rounded border border-edge bg-panel-2 px-2 py-1 text-compact text-ink-dim"
            >
              {{ trans('elements.tableElement.mergeSelfHelp') }}
            </p>
          </div>
        </div>
      </section-disclosure>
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

[data-component='field-table__merge-fields'] [data-component='designer-field'] {
  margin-bottom: 0;
}
@container merge-rules (min-width: 520px) {
  [data-component='field-table__merge-fields'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
