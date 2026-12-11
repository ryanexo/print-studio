<script setup lang="ts">
import { computed, h, ref } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { DataSource } from '../../../core/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { sourceAsField } from '../../../core/data-source'
import { sourceContainsCollection } from '../../../core/data-source-path'
import { documentVariableRegistry } from '../../../core/document-variables'
import { trans } from '../../../locales/runtime'
import DesignerField from '../forms/designer-field.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'
import FieldTree from './field-tree.vue'
import { useBindingExpression } from './use-binding-expression'
import { useBindingPreview } from './use-binding-preview'
import { useBindingSources } from './use-binding-sources'
import { useBindingSubmission } from './use-binding-submission'

const bem = useClassPrefix()
const props = defineProps<{
  /** 追加模式：提供「追加 / 替换」两个动作（内容类属性绑定用）；缺省仅替换 */
  appendable?: boolean
  /** 被绑定属性的现有内容（追加模式下的确认提示用） */
  currentContent?: string
  initialPath?: string
  /** field：选择标量字段；collection：仅可选数组字段（表格行 / 循环区块集合） */
  mode?: 'collection' | 'field'
  /** 相对模式：以该数组路径的元素字段为树根，输出相对路径（表格列绑定用） */
  relativeTo?: string
  /** 替换前必须确认的自定义提示。 */
  replaceWarning?: string
  sources: DataSource[]
  title?: string
}>()

const emit = defineEmits<{
  apply: [path: string, mode?: 'append' | 'replace']
  close: []
}>()
const {
  activeSource,
  availableSources,
  relativeFields,
  search,
  setActiveSource,
} = useBindingSources(props)
const {
  allowsFormatting,
  availablePresets,
  canSubmit,
  expression,
  initializeSelection,
  onSelect,
  presetKey,
  rejectedField,
  rejectedHintKey,
  selectedField,
  selectedPath,
  selectPreset,
  unsupportedFormat,
} = useBindingExpression(props, setActiveSource, () => activeSource.value)
const { previewMessageKey, previewValue, sampleValue } = useBindingPreview({
  expression,
  getRelativeTo: () => props.relativeTo,
  getSources: () => props.sources,
  selectedField,
  selectedPath,
  unsupportedFormat,
})
const {
  confirmingReplace,
  confirmReplace,
  setConfirmingReplace,
  submit,
  visible,
} = useBindingSubmission({
  canSubmit,
  expression,
  needsReplaceConfirmation: () =>
    Boolean(props.replaceWarning || props.currentContent?.trim()),
  onApply(path, mode) {
    emit('apply', path, mode)
  },
  onInvalid() {
    rejectedHintKey.value = 'designer.bindingPicker.expressionRequiredMessage'
  },
})
const documentVariables = computed(() => {
  return documentVariableRegistry.list().map((definition) => {
    let expression = `$document.${definition.name}`
    if (definition.type === 'date') {
      expression += ' | date:yyyy-MM-dd HH:mm:ss'
    }
    return { expression, label: definition.label(), name: definition.name }
  })
})
const sourceSearch = ref('')
const filteredSources = computed(() => {
  const query = sourceSearch.value.trim().toLowerCase()
  return availableSources.value.filter((source) => {
    return `${source.label} ${source.key} ${source.description ?? ''}`
      .toLowerCase()
      .includes(query)
  })
})
const presetOptions = computed(() => {
  return availablePresets.value.map((preset) => {
    return {
      label: trans(
        `designer.bindingPicker.preset${preset.key[0].toUpperCase()}${preset.key.slice(1)}`,
      ),
      value: preset.key,
    }
  })
})
const selectedFieldLabel = computed(() => {
  const variable = documentVariableRegistry.list().find((definition) => {
    return `$document.${definition.name}` === selectedPath.value
  })
  return (
    variable?.label() ||
    selectedField.value?.label ||
    selectedField.value?.name ||
    trans('designer.bindingPicker.notSelected')
  )
})

/** 确认条里展示的现有内容（过长截断） */
const currentContentDisplay = computed(() => {
  const value = props.currentContent ?? ''
  return value.length > 60 ? `${value.slice(0, 60)}…` : value
})

const hasTree = computed(() => {
  if (relativeFields.value !== null) {
    return relativeFields.value.length > 0
  }

  const source = activeSource.value
  if (props.mode === 'collection' && source?.type === 'array') {
    return Boolean(source.schema?.length)
  }
  return Boolean(source && (source.type !== 'object' || source.schema?.length))
})

const treeFields = computed(() => {
  if (relativeFields.value !== null) {
    return relativeFields.value
  }
  if (props.mode === 'collection' && activeSource.value?.type === 'array') {
    return activeSource.value.schema ?? []
  }
  return undefined
})

const treeHintKey = computed(() => {
  if (props.sources.length === 0) {
    return 'designer.bindingPicker.noSourcesMessage'
  }
  if (relativeFields.value !== null && relativeFields.value.length === 0) {
    return 'designer.bindingPicker.missingItemSchemaHint'
  }
  if (props.mode === 'collection') {
    if (activeSource.value?.type === 'array') {
      return 'designer.bindingPicker.noChildFieldsHint'
    }
    return 'designer.bindingPicker.collectionSelectionHint'
  }
  return 'designer.bindingPicker.selectFieldHint'
})

const submitActions = computed<ActionProps[]>(() => {
  if (!props.appendable) {
    return [
      {
        disabled: !canSubmit.value,
        id: 'replace',
        slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'check' })] },
        text: trans('designer.bindingPicker.applyButton'),
        theme: 'primary',
      },
    ]
  }
  return [
    {
      disabled: !canSubmit.value,
      id: 'append',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'plus' })] },
      text: trans('designer.bindingPicker.appendButton'),
      title: trans('designer.bindingPicker.appendTitle'),
      variant: 'outline',
    },
    {
      disabled: !canSubmit.value,
      id: 'replace',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'swap' })] },
      text: trans('designer.bindingPicker.replaceButton'),
      theme: 'primary',
      title: trans('designer.bindingPicker.replaceTitle'),
    },
  ]
})

const confirmActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'confirm-replace',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'swap' })] },
      text: trans('designer.bindingPicker.confirmReplaceButton'),
      theme: 'danger',
    },
    {
      id: 'cancel-replace',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'close' })] },
      text: trans('designer.bindingPicker.cancelButton'),
      variant: 'outline',
    },
  ]
})

function selectDocumentVariable(value: string): void {
  initializeSelection(value)
}

function selectSource(source: DataSource): void {
  setActiveSource(source)
  if (props.mode === 'collection' && !props.relativeTo) {
    onSelect(source.key, sourceAsField(source))
  }
}

function onSubmitClick(context: ButtonGroupClickContext): void {
  if (context.id === 'append' || context.id === 'replace') {
    submit(context.id)
  }
}

function onConfirmClick(context: ButtonGroupClickContext): void {
  if (context.id === 'confirm-replace') {
    confirmReplace()
  } else if (context.id === 'cancel-replace') {
    setConfirmingReplace(false)
  }
}
</script>

<template>
  <base-dialog
    :visible="visible"
    :title="title ?? trans('designer.bindingPicker.dialogTitle')"
    :width="1100"
    :height="680"
    :body-padding="false"
    :footer="false"
    @close="emit('close')"
  >
    <template #header>
      <icon name="link" class="h-4 w-4 text-accent" />
      <span class="text-xs text-ink">
        {{ title ?? trans('designer.bindingPicker.dialogTitle') }}
      </span>
    </template>

    <div
      data-test-part="binding-picker"
      class="flex flex-1 flex-col min-h-0 min-w-0"
      :class="bem('binding-picker')"
    >
      <div
        v-if="confirmingReplace"
        data-test-part="binding-picker__confirmation"
        class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-edge bg-panel-2 px-4 py-3"
        :class="bem('binding-picker__confirmation')"
      >
        <div
          class="flex min-w-0 grow basis-72 items-start gap-2 text-ink [font:var(--td-font-body-medium)]"
          role="alert"
        >
          <span class="flex h-[1lh] shrink-0 items-center text-danger">
            <icon name="swap" class="size-4" />
          </span>
          <span class="min-w-0 wrap-anywhere" :title="currentContent">
            {{
              replaceWarning ??
              trans('designer.bindingPicker.replaceWarning', {
                content: currentContentDisplay,
              })
            }}
          </span>
        </div>
        <button-group
          class="ml-auto"
          :actions="confirmActions"
          @click="onConfirmClick"
        />
      </div>
      <div
        data-component="binding-picker__main"
        class="grid flex-1 min-h-0"
        :class="bem('binding-picker__main')"
      >
        <!-- 第一层：选择数据源 -->
        <div
          data-component="binding-picker__sources"
          class="flex flex-col min-w-0 min-h-0 bg-panel-2 border-r border-edge"
          :class="bem('binding-picker__sources')"
        >
          <div
            v-if="availableSources.length"
            data-test-part="binding-picker__source-search"
            class="px-3 pt-4 pb-2.5"
            :class="bem('binding-picker__source-search')"
          >
            <t-input
              v-model="sourceSearch"
              clearable
              :placeholder="
                trans('designer.bindingPicker.searchSourcesPlaceholder')
              "
              :aria-label="
                trans('designer.bindingPicker.searchSourcesPlaceholder')
              "
            />
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <template v-if="mode !== 'collection' && !relativeTo">
              <div class="px-2 py-2 text-compact text-ink-dim">
                {{ trans('designer.documentVariables.sectionTitle') }}
              </div>
              <button
                v-for="variable in documentVariables"
                :key="variable.name"
                data-component="binding-picker__variable"
                :data-selected="selectedPath === `$document.${variable.name}`"
                type="button"
                class="flex items-center gap-2 w-full rounded text-left text-xs cursor-pointer hover:bg-panel-3"
                :class="[
                  bem('binding-picker__variable'),
                  {
                    [bem('binding-picker__variable--selected')]:
                      selectedPath === `$document.${variable.name}`,
                  },
                ]"
                :aria-pressed="selectedPath === `$document.${variable.name}`"
                @click="selectDocumentVariable(variable.expression)"
              >
                <icon name="file" class="h-3.5 w-3.5" />
                {{ variable.label }}
              </button>
            </template>
            <div
              v-if="mode !== 'collection' && !relativeTo"
              class="px-2 py-2 text-compact text-ink-dim"
            >
              {{ trans('designer.bindingPicker.dataSourcesLabel') }}
            </div>
            <button
              v-for="source in filteredSources"
              :key="source.key"
              data-component="binding-picker__source"
              type="button"
              class="flex items-center gap-2 w-full rounded text-left text-xs cursor-pointer"
              :aria-pressed="activeSource?.key === source.key"
              :class="[
                bem('binding-picker__source'),
                activeSource?.key === source.key
                  ? 'bg-accent/15 text-accent'
                  : 'text-ink hover:bg-panel-3',
              ]"
              @click="selectSource(source)"
            >
              <span
                data-component="binding-picker__source-icon"
                :class="bem('binding-picker__source-icon')"
              >
                <icon name="database" class="h-4 w-4" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate">
                  {{ source.label || source.key }}
                </span>
                <span class="block truncate text-caption text-ink-dim/70">
                  {{ source.description || source.key }}
                </span>
              </span>
              <span
                data-component="binding-picker__count"
                class="border border-edge text-caption text-ink-dim"
                :class="bem('binding-picker__count')"
              >
                {{
                  mode === 'collection'
                    ? trans(`designer.fieldTree.${source.type}`)
                    : (source.schema?.length ?? 0)
                }}
              </span>
            </button>
            <p
              v-if="sourceSearch && !filteredSources.length"
              class="px-2 py-3 text-compact text-ink-dim"
            >
              {{ trans('designer.bindingPicker.noSourceSearchResults') }}
            </p>
          </div>
        </div>

        <!-- 第二层：展开字段树 -->
        <div
          data-component="binding-picker__fields"
          class="flex flex-col min-w-0 min-h-0"
          :class="bem('binding-picker__fields')"
        >
          <div
            v-if="activeSource"
            data-component="binding-picker__overview"
            :class="bem('binding-picker__overview')"
          >
            <span
              data-component="binding-picker__overview-icon"
              :class="bem('binding-picker__overview-icon')"
            >
              <icon name="database" class="h-7 w-7" />
            </span>
            <div class="min-w-0 flex-1">
              <strong
                data-component="binding-picker__overview-title"
                :class="bem('binding-picker__overview-title')"
              >
                {{ activeSource.label || activeSource.key }}
              </strong>
              <p
                v-if="activeSource.description"
                data-component="binding-picker__overview-description"
                :class="bem('binding-picker__overview-description')"
              >
                {{ activeSource.description }}
              </p>
              <div
                data-component="binding-picker__metadata"
                :class="bem('binding-picker__metadata')"
              >
                <code>{{ activeSource.key }}</code>
                <span>
                  {{ trans(`designer.fieldTree.${activeSource.type}`) }}
                </span>
                <span
                  v-if="
                    activeSource.type === 'array' ||
                    activeSource.type === 'object'
                  "
                >
                  {{
                    trans('designer.bindingPicker.fieldCount', {
                      count: activeSource.schema?.length ?? 0,
                    })
                  }}
                </span>
              </div>
            </div>
          </div>
          <div
            data-component="binding-picker__fields-heading"
            :class="bem('binding-picker__fields-heading')"
          >
            <strong>
              {{
                relativeTo
                  ? trans('designer.bindingPicker.relativeFieldsLabel', {
                      collection: relativeTo,
                    })
                  : trans('designer.bindingPicker.selectFieldLabel')
              }}
            </strong>
            <p v-if="mode === 'collection' && hasTree">
              {{ trans('designer.bindingPicker.collectionSelectionHint') }}
            </p>
          </div>
          <div
            v-if="hasTree"
            data-test-part="binding-picker__search"
            class="px-4 py-3"
            :class="bem('binding-picker__search')"
          >
            <t-input
              v-model="search"
              clearable
              :placeholder="trans('designer.bindingPicker.searchPlaceholder')"
              :aria-label="trans('designer.bindingPicker.searchPlaceholder')"
            />
          </div>
          <div
            class="min-h-0 flex-1 overflow-y-auto [padding:0_10px_12px]"
            :class="bem('binding-picker__tree')"
          >
            <field-tree
              v-if="hasTree"
              :fields="treeFields"
              :path-prefix="
                mode === 'collection' &&
                activeSource?.type === 'array' &&
                !relativeTo
                  ? `${activeSource.key}[0]`
                  : undefined
              "
              :source="
                treeFields === undefined
                  ? (activeSource ?? undefined)
                  : undefined
              "
              :selected="selectedPath"
              :search="search"
              @select="onSelect"
            />
            <hint-text v-else class="my-2">
              {{ trans(treeHintKey, { collection: relativeTo }) }}
            </hint-text>
          </div>
        </div>
        <div
          data-component="binding-picker__details"
          class="border-l border-edge bg-panel-2 flex flex-col min-w-0 min-h-0"
          :class="bem('binding-picker__details')"
        >
          <div
            class="flex items-center gap-2 min-h-11 border-b border-edge [padding:0_16px]"
            :class="bem('binding-picker__detail-heading')"
          >
            <icon name="link" class="h-4 w-4 text-accent" />
            {{ trans('designer.bindingPicker.bindingSettings') }}
          </div>
          <div
            class="flex flex-1 flex-col gap-4.5 min-h-0 overflow-y-auto p-4"
            :class="bem('binding-picker__detail-body')"
          >
            <div
              class="flex flex-col items-start gap-2"
              :class="bem('binding-picker__selection')"
            >
              <span
                class="text-ink-dim text-compact"
                :class="bem('binding-picker__caption')"
              >
                {{ trans('designer.bindingPicker.selectedField') }}
              </span>
              <div
                data-component="binding-picker__selection-card"
                :class="bem('binding-picker__selection-card')"
              >
                <span
                  data-component="binding-picker__selection-icon"
                  :class="bem('binding-picker__selection-icon')"
                >
                  <icon name="link" class="h-4 w-4" />
                </span>
                <span class="min-w-0 flex-1">
                  <strong>{{ selectedFieldLabel }}</strong>
                  <code>{{ selectedPath || '—' }}</code>
                </span>
                <span
                  v-if="selectedField"
                  data-component="binding-picker__type"
                  :class="bem('binding-picker__type')"
                >
                  {{ trans(`designer.fieldTree.${selectedField.type}`) }}
                </span>
              </div>
            </div>
            <designer-field
              v-if="allowsFormatting"
              :label="trans('designer.bindingPicker.formatLabel')"
              stacked
            >
              <popup-layer-select
                data-control-width="long"
                :model-value="presetKey"
                :options="presetOptions"
                :disabled="!selectedField"
                :aria-label="trans('designer.bindingPicker.formatLabel')"
                @change="selectPreset"
              />
            </designer-field>
            <designer-field
              :label="trans('designer.bindingPicker.expressionStepLabel')"
              stacked
            >
              <code
                data-component="binding-picker__expression"
                class="block w-full border border-edge bg-app text-ink wrap-anywhere whitespace-pre-wrap select-text text-compact p-2.5 min-h-13.5 [border-left:2px_solid_var(--color-accent)] [border-radius:3px]"
                :class="bem('binding-picker__expression')"
              >
                {{ expression || '—' }}
              </code>
            </designer-field>
            <div
              data-component="binding-picker__preview"
              class="flex flex-col gap-2 border-t border-edge pt-4"
              :class="bem('binding-picker__preview')"
            >
              <span
                class="text-ink-dim text-compact"
                :class="bem('binding-picker__caption')"
              >
                {{ trans('designer.bindingPicker.samplePreview') }}
              </span>
              <output>
                <template v-if="previewMessageKey">
                  {{
                    trans(previewMessageKey, {
                      count: previewValue?.count ?? 0,
                    })
                  }}
                </template>
                <template v-else>{{ previewValue?.text ?? '—' }}</template>
              </output>
              <hint-text v-if="previewValue?.length">
                {{
                  trans('designer.samplePreview.truncated', {
                    length: previewValue.length,
                  })
                }}
              </hint-text>
              <hint-text v-if="previewValue?.formattingSkipped">
                {{ trans('designer.samplePreview.formattingSkipped') }}
              </hint-text>
              <hint-text v-if="previewValue?.typeMismatch" variant="danger">
                {{ trans('designer.samplePreview.typeMismatch') }}
              </hint-text>
              <hint-text
                v-if="relativeTo && selectedField && sampleValue !== undefined"
              >
                {{ trans('designer.samplePreview.firstItem') }}
              </hint-text>
            </div>
            <div
              v-if="canSubmit && !rejectedHintKey"
              data-component="binding-picker__valid"
              :class="bem('binding-picker__valid')"
              role="status"
            >
              <icon name="check" class="h-4 w-4 shrink-0" />
              {{ trans('designer.bindingPicker.selectionReady') }}
            </div>
            <hint-text v-if="unsupportedFormat" variant="danger">
              {{ trans('designer.bindingPicker.unsupportedFormat') }}
            </hint-text>
            <hint-text
              v-if="rejectedHintKey"
              class="mt-1"
              variant="danger"
              role="alert"
            >
              {{
                trans(rejectedHintKey, {
                  fieldName: rejectedField?.label || rejectedField?.name,
                  fieldType: trans(
                    rejectedField?.type === 'array'
                      ? 'designer.bindingPicker.arrayType'
                      : 'designer.bindingPicker.objectType',
                  ),
                })
              }}
            </hint-text>
            <hint-text
              v-if="
                mode === 'collection' &&
                rejectedHintKey &&
                activeSource?.type === 'object' &&
                sourceContainsCollection(activeSource)
              "
            >
              {{ trans('designer.bindingPicker.selectNestedArrayHint') }}
            </hint-text>
          </div>
        </div>
      </div>
      <div
        v-if="!confirmingReplace"
        data-component="binding-picker__actions"
        :class="bem('binding-picker__actions')"
      >
        <div
          data-component="binding-picker__action-buttons"
          :class="bem('binding-picker__action-buttons')"
        >
          <t-button variant="outline" @click="emit('close')">
            {{ trans('designer.bindingPicker.cancelButton') }}
          </t-button>
          <button-group :actions="submitActions" @click="onSubmitClick" />
        </div>
      </div>
    </div>
  </base-dialog>
</template>

<style scoped>
[data-component='binding-picker__main'] {
  grid-template-columns: minmax(0, 230px) minmax(0, 1fr) minmax(0, 300px);
}
[data-component='binding-picker__source'],
[data-component='binding-picker__variable'] {
  margin-bottom: 5px;
  padding: 10px 8px;
}
[data-component='binding-picker__source-icon'],
[data-component='binding-picker__selection-icon'] {
  display: flex;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
[data-component='binding-picker__variable'][data-selected='true'] {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}
:global(
  :root[theme-mode='light']
    [data-component='binding-picker__source'][aria-pressed='true']
),
:global(
  :root[theme-mode='light']
    [data-component='binding-picker__variable'][data-selected='true']
) {
  color: var(--color-on-selected);
  background: var(--color-selected);
}
[data-component='binding-picker__count'],
[data-component='binding-picker__type'] {
  flex-shrink: 0;
  padding: 2px 6px;
  border: 1px solid var(--color-edge);
  border-radius: 4px;
  color: var(--color-ink-dim);
  font-size: 10px;
}
[data-component='binding-picker__overview'] {
  display: flex;
  flex-shrink: 0;
  gap: 14px;
  align-items: flex-start;
  margin: 12px 12px 0;
  padding: 16px;
  border: 1px solid var(--color-edge);
  border-radius: 8px;
  background: var(--color-panel-2);
}
[data-component='binding-picker__overview-icon'] {
  display: flex;
  width: 50px;
  height: 50px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
[data-component='binding-picker__overview-title'] {
  display: block;
  overflow-wrap: anywhere;
  font-size: 15px;
}
[data-component='binding-picker__overview-description'] {
  margin: 4px 0 0;
  color: var(--color-ink-dim);
  font-size: 12px;
  overflow-wrap: anywhere;
}
[data-component='binding-picker__metadata'] {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 10px;
  color: var(--color-ink-dim);
  font-size: 11px;
  overflow-wrap: anywhere;
}
[data-component='binding-picker__fields-heading'] {
  padding: 16px 16px 12px;
  border-bottom: 1px solid var(--color-edge);
}
[data-component='binding-picker__fields-heading'] strong {
  font-size: 13px;
}
[data-component='binding-picker__fields-heading'] p {
  margin: 6px 0 0;
  color: var(--color-ink-dim);
  font-size: 11px;
}
[data-component='binding-picker__selection-card'] {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-panel);
}
[data-component='binding-picker__selection-card'] strong,
[data-component='binding-picker__selection-card'] code {
  display: block;
  overflow-wrap: anywhere;
}
[data-component='binding-picker__selection-card'] strong {
  font-size: 13px;
  font-weight: 600;
}
[data-component='binding-picker__selection-card'] code,
[data-component='binding-picker__expression'] {
  margin-top: 4px;
  color: var(--color-ink-dim);
  font-size: 11px;
  user-select: text;
}
[data-component='binding-picker__preview'] output {
  min-height: 48px;
  max-height: 160px;
  overflow-y: auto;
  overflow-wrap: anywhere;
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: 6px;
  background: var(--color-panel);
  white-space: pre-wrap;
  user-select: text;
  font-size: 13px;
}
[data-component='binding-picker__valid'] {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--td-success-color);
  border-radius: 6px;
  color: var(--td-success-color);
  font-size: 12px;
}
[data-component='binding-picker__actions'] {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--color-edge);
  background: var(--color-panel-2);
}
[data-component='binding-picker__action-buttons'] {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
@media (max-width: 800px) {
  [data-component='binding-picker__main'] {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) minmax(0, 3fr);
  }
}
@media (max-width: 560px) {
  [data-component='binding-picker__main'] {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  [data-component='binding-picker__sources'],
  [data-component='binding-picker__fields'],
  [data-component='binding-picker__details'] {
    flex: none;
    max-height: 360px;
  }
}
</style>
