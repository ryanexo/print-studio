<script setup lang="ts">
import { computed, h, nextTick, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { DataSource, DataSourceField } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import {
  createDataContext,
  resolvePath,
  resolveTemplateString,
  WarningCollector,
} from '@/core/data-context'
import { documentVariableRegistry } from '@/core/document-variables'
import { createSamplePreview } from '@/designer/services/sample-preview'
import { trans } from '@/locales/runtime'

import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'
import DesignerField from '../forms/designer-field.vue'
import { bindingPresets } from './binding-presets'
import FieldTree from './field-tree.vue'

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
  sources: DataSource[]
  title?: string
}>()

const emit = defineEmits<{
  apply: [path: string, mode?: 'append' | 'replace']
  close: []
}>()

const activeSource = ref<DataSource | null>(null)
const visible = ref(true)
const documentVariables = computed(() => {
  return documentVariableRegistry.list().map((definition) => {
    let expression = `$document.${definition.name}`
    if (definition.type === 'date') {
      expression += ' | date:yyyy-MM-dd HH:mm:ss'
    }
    return { expression, label: definition.label(), name: definition.name }
  })
})
const selectedPath = ref('')
const presetKey = ref('original')
const search = ref('')
const selectedField = ref<DataSourceField | null>(null)
const unsupportedFormat = ref(false)
const allowsFormatting = computed(() => {
  return props.mode !== 'collection' && !props.relativeTo
})
const presetOptions = computed(() => {
  return bindingPresets.map((preset) => {
    return {
      label: trans(
        `designer.bindingPicker.preset${preset.key[0].toUpperCase()}${preset.key.slice(1)}`,
      ),
      value: preset.key,
    }
  })
})
const expression = computed(() => {
  const preset = bindingPresets.find((option) => {
    return option.key === presetKey.value
  })
  if (allowsFormatting.value && preset?.expression && selectedPath.value) {
    return `${selectedPath.value} | ${preset.expression}`
  }
  return selectedPath.value
})
const sampleValue = computed(() => {
  const root = Object.fromEntries(
    props.sources.map((source) => {
      return [source.key, source.sampleData]
    }),
  )
  const context = createDataContext(root)
  if (props.relativeTo) {
    const collection = resolvePath(context, props.relativeTo)
    if (!Array.isArray(collection) || collection.length === 0) {
      return undefined
    }
    context.loops.push({
      collectionPath: props.relativeTo,
      index: 0,
      item: collection[0],
    })
  }
  return resolvePath(context, selectedPath.value)
})
const previewValue = computed(() => {
  if (!selectedField.value) {
    return null
  }
  const suffix = expression.value.slice(selectedPath.value.length)
  return createSamplePreview(sampleValue.value, {
    expectedType: selectedField.value.type,
    format:
      suffix && !unsupportedFormat.value
        ? (value) => {
            return resolveTemplateString(
              `{{ value${suffix} }}`,
              createDataContext({ value }),
              new WarningCollector(),
            )
          }
        : undefined,
  })
})
const previewMessageKey = computed(() => {
  const preview = previewValue.value
  if (!preview || preview.kind === 'text') {
    return null
  }
  if (preview.kind === 'array') {
    return preview.count === 0
      ? 'designer.samplePreview.emptyArray'
      : 'designer.samplePreview.array'
  }
  return `designer.samplePreview.${preview.kind}`
})
const canSubmit = computed(() => {
  return Boolean(
    selectedPath.value && selectedField.value && !unsupportedFormat.value,
  )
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
/** 点击了不可选字段时的提示（如集合模式下点了标量） */
const rejectedHintKey = ref('')
const rejectedField = ref<DataSourceField | null>(null)
/** 替换有内容时的二次确认状态 */
const confirmingReplace = ref(false)

/** 现有内容是否有实际值（非空白） */
const hasContent = computed(() => {
  return Boolean(props.currentContent && props.currentContent.trim().length > 0)
})

/** 确认条里展示的现有内容（过长截断） */
const currentContentDisplay = computed(() => {
  const value = props.currentContent ?? ''
  return value.length > 60 ? `${value.slice(0, 60)}…` : value
})
const availableSources = computed(() => {
  if (!props.relativeTo) {
    return props.sources
  }
  return props.sources.filter((source) => {
    return Boolean(findArrayFieldByBindingPath(source, props.relativeTo ?? ''))
  })
})

/** 相对模式：定位 relativeTo 指向的数组字段（绑定路径，含数据源键），取其元素字段作为树根 */
const relativeFields = computed<DataSourceField[] | null>(() => {
  if (!props.relativeTo) {
    return null
  }
  for (const source of props.sources) {
    const field = findArrayFieldByBindingPath(source, props.relativeTo)
    if (field) {
      return field.children ?? []
    }
  }
  return []
})

const treeFields = computed<DataSourceField[]>(() => {
  if (relativeFields.value) {
    return relativeFields.value
  }
  return activeSource.value?.schema ?? []
})

/** 树根前缀 = 数据源键（相对模式下根为循环元素字段，无前缀） */
const treePrefix = computed(() => {
  return relativeFields.value ? '' : (activeSource.value?.key ?? '')
})

/** schema 根部仅一个数组字段 → 该数组即数据源本身（路径 = 数据源键，字段名不参与路径） */
const isTransparentRoot = computed(() => {
  if (relativeFields.value) {
    return false
  }
  const schema = activeSource.value?.schema ?? []
  return schema.length === 1 && schema[0].type === 'array'
})

const treeHintKey = computed(() => {
  if (props.sources.length === 0) {
    return 'designer.bindingPicker.noSourcesHint'
  }
  if (relativeFields.value !== null && relativeFields.value.length === 0) {
    return 'designer.bindingPicker.missingItemSchemaHint'
  }
  if (props.mode === 'collection') {
    return 'designer.bindingPicker.selectArrayHint'
  }
  return 'designer.bindingPicker.selectFieldHint'
})

const submitActions = computed<ActionProps[]>(() => {
  if (!props.appendable) {
    return [
      {
        disabled: !canSubmit.value,
        id: 'replace',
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
      text: trans('designer.bindingPicker.confirmReplaceButton'),
      theme: 'danger',
    },
    {
      id: 'cancel-replace',
      text: trans('designer.bindingPicker.cancelButton'),
      variant: 'outline',
    },
  ]
})

function setActiveSource(source: DataSource | null): void {
  activeSource.value = source
  search.value = ''
}

function selectDocumentVariable(value: string): void {
  initializeSelection(value)
}

function setConfirmingReplace(visible: boolean): void {
  confirmingReplace.value = visible
}

function containsArray(fields: DataSourceField[]): boolean {
  return fields.some((field) => {
    return field.type === 'array' || containsArray(field.children ?? [])
  })
}

function onSelect(path: string, field: DataSourceField): void {
  rejectedHintKey.value = ''
  rejectedField.value = field
  if (props.mode === 'collection') {
    if (field.type === 'array') {
      selectedPath.value = path
      selectedField.value = field
      unsupportedFormat.value = false
      return
    }
    rejectedHintKey.value = 'designer.bindingPicker.arrayRequiredMessage'
    return
  }
  if (field.type === 'object' || field.type === 'array') {
    rejectedHintKey.value = 'designer.bindingPicker.scalarRequiredMessage'
    return
  }
  selectedPath.value = path
  selectedField.value = field
  presetKey.value = 'original'
  unsupportedFormat.value = false
  setConfirmingReplace(false)
}

function initializeSelection(value: string): void {
  rejectedHintKey.value = ''
  setConfirmingReplace(false)
  const normalized = value.trim().replace(/^\{\{\s*|\s*\}\}$/g, '')
  const [path = '', ...formatParts] = normalized.split('|')
  selectedPath.value = path.trim()
  const format = formatParts.join('|').trim()
  const preset = bindingPresets.find((option) => {
    return option.expression === format
  })
  presetKey.value = preset?.key ?? 'original'
  unsupportedFormat.value =
    !preset || (!allowsFormatting.value && Boolean(format))
  selectedField.value = null
  const variable = documentVariableRegistry.list().find((definition) => {
    return `$document.${definition.name}` === selectedPath.value
  })
  if (variable && allowsFormatting.value) {
    selectedField.value = {
      label: variable.label(),
      name: variable.name,
      type: variable.type,
    }
    return
  }
  for (const source of props.sources) {
    const prefix = `${source.key}.`
    let field: DataSourceField | undefined
    if (props.relativeTo) {
      const collection = findArrayFieldByBindingPath(source, props.relativeTo)
      field = findFieldByPath(collection?.children ?? [], selectedPath.value)
    } else if (selectedPath.value === source.key) {
      field = findArrayFieldByBindingPath(source, source.key)
    } else if (selectedPath.value.startsWith(`${source.key}[0].`)) {
      const collection = findArrayFieldByBindingPath(source, source.key)
      field = findFieldByPath(
        collection?.children ?? [],
        selectedPath.value.slice(source.key.length + 4).replaceAll('[0]', ''),
      )
    } else if (selectedPath.value.startsWith(prefix)) {
      field = findFieldByPath(
        source.schema,
        selectedPath.value.slice(prefix.length).replaceAll('[0]', ''),
      )
    }
    if (field) {
      const valid =
        props.mode === 'collection'
          ? field.type === 'array'
          : field.type !== 'array' && field.type !== 'object'
      selectedField.value = valid ? field : null
      setActiveSource(source)
      return
    }
  }
}

function selectPreset(value: unknown): void {
  if (
    !bindingPresets.some((preset) => {
      return preset.key === value
    })
  ) {
    return
  }
  presetKey.value = String(value)
  unsupportedFormat.value = false
  setConfirmingReplace(false)
}

/** 追加 / 替换统一入口：替换有内容时先进入二次确认，不直接写入 */
function submit(mode: 'append' | 'replace'): void {
  const value = expression.value.trim()
  if (!canSubmit.value) {
    rejectedHintKey.value = 'designer.bindingPicker.expressionRequiredMessage'
    return
  }
  if (mode === 'replace' && hasContent.value) {
    setConfirmingReplace(true)
    return
  }
  void applySelection(value, mode)
}

async function applySelection(
  path: string,
  mode: 'append' | 'replace',
): Promise<void> {
  visible.value = false
  await nextTick()
  emit('apply', path, mode)
}

/** 确认条中的「确认替换」 */
function confirmReplace(): void {
  const value = expression.value.trim()
  setConfirmingReplace(false)
  if (!canSubmit.value) {
    return
  }
  void applySelection(value, 'replace')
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

function findFieldByPath(
  fields: DataSourceField[],
  path: string,
): DataSourceField | undefined {
  const segments = path.split('.')
  let current = fields
  let found: DataSourceField | undefined
  for (const segment of segments) {
    found = current.find((field) => {
      return field.name === segment
    })
    if (!found) {
      return undefined
    }
    current = found.children ?? []
  }
  return found
}

/** 按绑定路径定位数据源内的数组字段：路径以数据源键开头；透明根数组的绑定路径即数据源键 */
function findArrayFieldByBindingPath(
  source: DataSource,
  path: string,
): DataSourceField | undefined {
  if (path === source.key) {
    const root = source.schema
    return root.length === 1 && root[0].type === 'array' ? root[0] : undefined
  }
  const prefix = `${source.key}.`
  if (!path.startsWith(prefix)) {
    return undefined
  }
  const field = findFieldByPath(source.schema, path.slice(prefix.length))
  return field?.type === 'array' ? field : undefined
}

watch(
  () => {
    return availableSources.value
  },
  (sources) => {
    if (sources.length === 0) {
      setActiveSource(null)
      return
    }
    if (!sources.includes(activeSource.value as DataSource)) {
      const preferred =
        props.mode === 'collection'
          ? sources.find((source) => {
              return containsArray(source.schema)
            })
          : undefined
      setActiveSource(preferred ?? sources[0])
    }
  },
  { immediate: true },
)

watch(
  () => {
    return props.initialPath
  },
  (path) => {
    initializeSelection(path ?? '')
  },
  { immediate: true },
)
</script>

<template>
  <base-dialog
    :visible="visible"
    :title="title ?? trans('designer.bindingPicker.dialogTitle')"
    :width="960"
    :height="600"
    :body-padding="false"
    :footer="false"
    @close="emit('close')"
  >
    <template #header>
      <icon name="link" class="h-4 w-4 text-accent" />
      <span class="text-[12px] text-ink">
        {{ title ?? trans('designer.bindingPicker.dialogTitle') }}
      </span>
    </template>

    <div class="binding-picker">
      <!-- 第一层：选择数据源 -->
      <div class="binding-picker__sources">
        <div
          class="px-3 pb-1 pt-2 text-[10px] uppercase tracking-wide text-ink-dim"
        >
          {{ trans('designer.bindingPicker.sourceStepLabel') }}
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          <template v-if="mode !== 'collection' && !relativeTo">
            <div class="px-2 py-2 text-[11px] text-ink-dim">
              {{ trans('designer.documentVariables.sectionTitle') }}
            </div>
            <button
              v-for="variable in documentVariables"
              :key="variable.name"
              type="button"
              class="binding-picker__variable"
              :class="{
                'binding-picker__variable--selected':
                  selectedPath === `$document.${variable.name}`,
              }"
              :aria-pressed="selectedPath === `$document.${variable.name}`"
              @click="selectDocumentVariable(variable.expression)"
            >
              <icon name="file" class="h-3.5 w-3.5" />
              {{ variable.label }}
            </button>
          </template>
          <div class="px-2 py-2 text-[11px] text-ink-dim">
            {{ trans('designer.bindingPicker.dataSourcesLabel') }}
          </div>
          <button
            v-for="source in availableSources"
            :key="source.key"
            type="button"
            class="binding-picker__source"
            :aria-pressed="activeSource?.key === source.key"
            :class="
              activeSource?.key === source.key
                ? 'bg-accent/15 text-accent'
                : 'text-ink hover:bg-panel-3'
            "
            @click="setActiveSource(source)"
          >
            <icon name="database" class="h-3.5 w-3.5 shrink-0" />
            <span class="min-w-0 flex-1">
              <span class="block truncate">{{ source.label }}</span>
              <span class="block truncate text-[10px] text-ink-dim/70">
                {{ source.key }}
              </span>
            </span>
            <span class="binding-picker__count">
              {{ source.schema.length }}
            </span>
          </button>
          <hint-text v-if="sources.length === 0" class="px-2 py-3" size="md">
            {{ trans('designer.bindingPicker.noSourcesMessage') }}
          </hint-text>
        </div>
      </div>

      <!-- 第二层：展开字段树 -->
      <div class="binding-picker__fields">
        <div
          class="flex shrink-0 items-center gap-2 px-3 pb-1 pt-2 text-[10px] uppercase tracking-wide text-ink-dim"
        >
          <span>
            {{
              relativeTo
                ? trans('designer.bindingPicker.relativeFieldsLabel', {
                    collection: relativeTo,
                  })
                : trans('designer.bindingPicker.selectFieldLabel')
            }}
          </span>
        </div>
        <div class="binding-picker__search">
          <t-input
            v-model="search"
            clearable
            :placeholder="trans('designer.bindingPicker.searchPlaceholder')"
            :aria-label="trans('designer.bindingPicker.searchPlaceholder')"
          />
          <div class="binding-picker__scope">
            <icon name="database" class="h-3 w-3 shrink-0" />
            <span>
              {{
                relativeTo ||
                activeSource?.label ||
                trans('designer.bindingPicker.noSourcesHint')
              }}
            </span>
          </div>
        </div>
        <div class="binding-picker__tree">
          <field-tree
            v-if="treeFields.length > 0"
            :fields="treeFields"
            :path-prefix="treePrefix"
            :array-indexing="!relativeTo"
            :transparent-root-array="isTransparentRoot"
            :selected="selectedPath"
            :search="search"
            @select="onSelect"
          />
          <hint-text v-else class="py-3" size="md">
            {{ trans(treeHintKey, { collection: relativeTo }) }}
          </hint-text>
        </div>
      </div>
      <div class="binding-picker__details">
        <div class="binding-picker__detail-heading">
          <icon name="link" class="h-4 w-4 text-accent" />
          {{ trans('designer.bindingPicker.bindingSettings') }}
        </div>
        <div class="binding-picker__detail-body">
          <div class="binding-picker__selection">
            <span class="binding-picker__caption">
              {{ trans('designer.bindingPicker.selectedField') }}
            </span>
            <strong>{{ selectedFieldLabel }}</strong>
            <code>{{ selectedPath || '—' }}</code>
            <span v-if="selectedField" class="binding-picker__type">
              {{ trans(`designer.fieldTree.${selectedField.type}`) }}
            </span>
          </div>
          <designer-field
            v-if="allowsFormatting"
            :label="trans('designer.bindingPicker.formatLabel')"
            stacked
          >
            <t-select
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
            <code class="binding-picker__expression">
              {{ expression || '—' }}
            </code>
          </designer-field>
          <div class="binding-picker__preview">
            <span class="binding-picker__caption">
              {{ trans('designer.bindingPicker.samplePreview') }}
            </span>
            <output>
              <template v-if="previewMessageKey">
                {{
                  trans(previewMessageKey, { count: previewValue?.count ?? 0 })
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
          <hint-text v-if="unsupportedFormat" variant="danger">
            {{ trans('designer.bindingPicker.unsupportedFormat') }}
          </hint-text>
          <hint-text v-if="rejectedHintKey" class="mt-1" variant="danger">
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
        </div>
        <div class="binding-picker__actions">
          <!-- 替换二次确认：现有内容将被覆盖，须用户确认后才写入 -->
          <div v-if="confirmingReplace" class="binding-picker__confirmation">
            <icon name="swap" class="h-3.5 w-3.5 shrink-0 text-danger" />
            <span class="min-w-0 text-[11px] text-ink" :title="currentContent">
              {{
                trans('designer.bindingPicker.replaceWarning', {
                  content: currentContentDisplay,
                })
              }}
            </span>
            <button-group :actions="confirmActions" @click="onConfirmClick" />
          </div>
          <button-group :actions="submitActions" @click="onSubmitClick" />
        </div>
      </div>
    </div>
  </base-dialog>
</template>

<style scoped>
.binding-picker {
  display: grid;
  grid-template-columns: 180px minmax(220px, 1fr) 300px;
  flex: 1;
  min-height: 0;
}
.binding-picker__sources {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--color-panel-2);
  border-right: 1px solid var(--color-edge);
}
.binding-picker__source,
.binding-picker__variable {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-bottom: 4px;
  padding: 9px 8px;
  border-radius: 4px;
  text-align: left;
  font-size: 12px;
  cursor: pointer;
}
.binding-picker__variable:hover {
  background: var(--color-panel-3);
}
.binding-picker__variable--selected {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}
.binding-picker__count,
.binding-picker__type {
  padding: 2px 6px;
  border: 1px solid var(--color-edge);
  border-radius: 3px;
  font-size: 10px;
  color: var(--color-ink-dim);
}
.binding-picker__fields,
.binding-picker__details {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.binding-picker__search {
  padding: 8px 12px 0;
}
.binding-picker__scope {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 0;
  color: var(--color-ink-dim);
  font-size: 11px;
  overflow-wrap: anywhere;
}
.binding-picker__tree {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 0 10px 12px;
}
.binding-picker__details {
  border-left: 1px solid var(--color-edge);
  background: var(--color-panel-2);
}
.binding-picker__detail-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border-bottom: 1px solid var(--color-edge);
}
.binding-picker__detail-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}
.binding-picker__selection {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.binding-picker__selection strong {
  font-size: 14px;
  font-weight: 600;
}
.binding-picker__selection code,
.binding-picker__expression {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;
  font-size: 11px;
}
.binding-picker__caption {
  color: var(--color-ink-dim);
  font-size: 11px;
}
.binding-picker__expression {
  display: block;
  width: 100%;
  padding: 10px;
  min-height: 54px;
  border: 1px solid var(--color-edge);
  border-left: 2px solid var(--color-accent);
  border-radius: 3px;
  background: var(--color-app);
  color: var(--color-ink);
}
.binding-picker__preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-top: 1px solid var(--color-edge);
  padding-top: 16px;
}
.binding-picker__preview output {
  min-height: 48px;
  max-height: 160px;
  overflow-y: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;
  font-size: 15px;
}
.binding-picker__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--color-edge);
}
.binding-picker__confirmation {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
  padding: 10px;
  border: 1px solid var(--color-danger);
  border-radius: 4px;
  overflow-wrap: anywhere;
}
@media (max-width: 800px) {
  .binding-picker {
    grid-template-columns: 140px minmax(160px, 1fr) 240px;
  }
}
</style>
