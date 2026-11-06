<script setup lang="ts">
import { computed, h, nextTick, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { DataSource, DataSourceField } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { documentVariableRegistry } from '@/core/document-variables'
import { trans } from '@/locales/runtime'

import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'
import DesignerField from '../forms/designer-field.vue'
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
const expression = ref('')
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

function setActiveSource(source: DataSource | null): void {
  activeSource.value = source
}

function selectDocumentVariable(value: string): void {
  expression.value = value
  selectedPath.value = ''
}

function setConfirmingReplace(visible: boolean): void {
  confirmingReplace.value = visible
}

watch(expression, () => {
  // 表达式变化（重新选择字段 / 手动编辑）时撤销待确认状态
  setConfirmingReplace(false)
})

/** schema 树中是否含有数组字段（任意层级） */
function containsArray(fields: DataSourceField[]): boolean {
  return fields.some((field) => {
    return field.type === 'array' || containsArray(field.children ?? [])
  })
}

watch(
  () => {
    return props.sources
  },
  (sources) => {
    if (sources.length === 0) {
      setActiveSource(null)
      return
    }
    if (!sources.includes(activeSource.value as DataSource)) {
      // 集合模式优先落在含数组字段的数据源，避免打开即"全场不可点"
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
    expression.value = path ?? ''
    selectedPath.value = ''
  },
  { immediate: true },
)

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

const modeHintKey = computed(() => {
  if (props.mode === 'collection') {
    return 'designer.bindingPicker.arrayOnlyHint'
  }
  if (props.relativeTo) {
    return 'designer.bindingPicker.relativePathHint'
  }
  if (props.appendable) {
    return 'designer.bindingPicker.appendOrReplaceHint'
  }
  return 'designer.bindingPicker.absolutePathHint'
})

/** 字段树点击统一裁决：可选则生成表达式（集合模式点中数组直接应用），不可选给出原因 */
function onSelect(path: string, field: DataSourceField): void {
  rejectedHintKey.value = ''
  rejectedField.value = field
  if (props.mode === 'collection') {
    if (field.type === 'array') {
      selectedPath.value = path
      expression.value = path
      void applySelection(path, 'replace')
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
  expression.value = path
}

/** 追加 / 替换统一入口：替换有内容时先进入二次确认，不直接写入 */
function submit(mode: 'append' | 'replace'): void {
  const value = expression.value.trim()
  if (!value) {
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
  if (!value) {
    return
  }
  void applySelection(value, 'replace')
}

/** 表达式行动作：追加模式为「追加 / 替换」，否则仅「应用」 */
const submitActions = computed<ActionProps[]>(() => {
  if (!props.appendable) {
    return [
      {
        id: 'replace',
        text: trans('designer.bindingPicker.applyButton'),
        theme: 'primary',
      },
    ]
  }
  return [
    {
      id: 'append',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'plus' })] },
      text: trans('designer.bindingPicker.appendButton'),
      title: trans('designer.bindingPicker.appendTitle'),
      variant: 'outline',
    },
    {
      id: 'replace',
      slots: { icon: () => [h(Icon, { class: 'h-3 w-3', name: 'swap' })] },
      text: trans('designer.bindingPicker.replaceButton'),
      theme: 'primary',
      title: trans('designer.bindingPicker.replaceTitle'),
    },
  ]
})

function onSubmitClick(context: ButtonGroupClickContext): void {
  if (context.id === 'append' || context.id === 'replace') {
    submit(context.id)
  }
}

/** 替换二次确认条动作 */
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
</script>

<template>
  <base-dialog
    :visible="visible"
    :title="title ?? trans('designer.bindingPicker.dialogTitle')"
    :width="720"
    :height="520"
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

    <div class="flex min-h-0 flex-1">
      <!-- 第一层：选择数据源 -->
      <div
        class="flex w-[27%] max-w-[190px] shrink-0 flex-col border-r border-edge bg-panel-2"
      >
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
              class="mb-1 block w-full rounded-sm px-2 py-1.5 text-left text-[11px] text-ink hover:bg-panel-3"
              @click="selectDocumentVariable(variable.expression)"
            >
              {{ variable.label }}
            </button>
          </template>
          <button
            v-for="source in sources"
            :key="source.key"
            type="button"
            class="mb-1 flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-[11px]"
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
          </button>
          <hint-text v-if="sources.length === 0" class="px-2 py-3" size="md">
            {{ trans('designer.bindingPicker.noSourcesMessage') }}
          </hint-text>
        </div>
      </div>

      <!-- 第二层：展开字段树 -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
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
        <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          <field-tree
            v-if="treeFields.length > 0"
            :fields="treeFields"
            :path-prefix="treePrefix"
            :array-indexing="!relativeTo"
            :transparent-root-array="isTransparentRoot"
            :selected="selectedPath"
            @select="onSelect"
          />
          <hint-text v-else class="py-3" size="md">
            {{ trans(treeHintKey, { collection: relativeTo }) }}
          </hint-text>
        </div>

        <!-- 第三层：表达式预览 + 手动输入 -->
        <div class="shrink-0 border-t border-edge px-3 py-2">
          <designer-field
            :label="trans('designer.bindingPicker.expressionStepLabel')"
            stacked
          >
            <div class="flex flex-wrap items-center gap-2">
              <t-input
                v-model="expression"
                class="min-w-0 flex-1"
                :placeholder="trans('designer.bindingPicker.pathPlaceholder')"
                :spellcheck="false"
              />
              <button-group
                class="shrink-0"
                :actions="submitActions"
                @click="onSubmitClick"
              />
            </div>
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
            <!-- 替换二次确认：现有内容将被覆盖，须用户确认后才写入 -->
            <div
              v-if="confirmingReplace"
              class="mt-1 flex items-center gap-2 rounded-sm border border-danger/40 bg-danger/10 px-2 py-1"
            >
              <icon name="swap" class="h-3.5 w-3.5 shrink-0 text-danger" />
              <span
                class="min-w-0 flex-1 truncate text-[11px] text-ink"
                :title="currentContent"
              >
                {{
                  trans('designer.bindingPicker.replaceWarning', {
                    content: currentContentDisplay,
                  })
                }}
              </span>
              <button-group :actions="confirmActions" @click="onConfirmClick" />
            </div>
            <hint-text class="mt-1" :text="trans(modeHintKey)" />
          </designer-field>
        </div>
      </div>
    </div>
  </base-dialog>
</template>
