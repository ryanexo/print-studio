<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { DataSource } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { inferSchemaFromValue, isValidSourceKey } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import DialogTabs from '../../ui/dialog-tabs.vue'
import FormBlock from '../../ui/form-block.vue'
import HintText from '../../ui/hint-text.vue'
import Icon from '../../ui/icon.vue'
import SchemaTreeEditor from '../binding/schema-tree-editor.vue'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'

/** 右侧编辑区 tab：基础信息 / 数据结构 / 示例数据 */
type DataSourceTab = 'basic' | 'sample' | 'schema'

const jsonAutosize = { maxRows: 16, minRows: 7 }
const store = useEditorContext().store()

const sources = computed<DataSource[]>(() => {
  return store.dataSource.list
})
const activeTab = ref<DataSourceTab>('basic')
const editingKey = ref<null | string>(null)
const draft = ref<DataSource | null>(null)
const sampleJson = ref('')
const sampleErrorKey = ref('')
const sampleErrorDetail = ref('')
const keyTouched = ref(false)
const savedDraft = ref('')
const pendingRemoval = ref<DataSource | null>(null)
const editingSource = computed(() => {
  return store.dataSource.get(editingKey.value ?? '')
})
const draftSnapshot = computed(() => {
  return JSON.stringify([draft.value, sampleJson.value])
})
const statusKey = computed(() => {
  if (editingKey.value === null) {
    return 'designer.dataSourceDialog.newDraftHint'
  }
  return draftSnapshot.value === savedDraft.value
    ? 'designer.dataSourceDialog.savedHint'
    : 'designer.dataSourceDialog.unsavedHint'
})

const keyErrorKey = computed(() => {
  const key = draft.value?.key?.trim() ?? ''
  if (!key) {
    return 'designer.dataSourceDialog.keyRequiredError'
  }
  if (!isValidSourceKey(key)) {
    return 'designer.dataSourceDialog.invalidKeyError'
  }
  const conflict = key !== editingKey.value && store.dataSource.has(key)
  if (conflict) {
    return 'designer.dataSourceDialog.duplicateKeyError'
  }
  return ''
})

const sourceValues = computed<SFormValues>({
  get() {
    return {
      description: draft.value?.description,
      key: draft.value?.key,
      label: draft.value?.label,
    }
  },
  set(values) {
    if (!draft.value) {
      return
    }
    draft.value.key = String(values.key ?? '')
    draft.value.label = String(values.label ?? '')
    draft.value.description = String(values.description ?? '')
  },
})

const sourceSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'key',
      itemProps: {
        tips:
          keyTouched.value && keyErrorKey.value
            ? trans(keyErrorKey.value, { sourceKey: draft.value?.key.trim() })
            : '',
      },
      label: trans('designer.dataSourceDialog.keyLabel'),
      props: {
        onBlur: () => {
          keyTouched.value = true
        },
        placeholder: trans('designer.dataSourceDialog.keyPlaceholder'),
        spellcheck: false,
      },
      status: keyTouched.value && keyErrorKey.value ? 'error' : undefined,
      type: 'input',
    },
    {
      field: 'label',
      label: trans('designer.dataSourceDialog.nameLabel'),
      props: {
        placeholder: trans('designer.dataSourceDialog.namePlaceholder'),
      },
      type: 'input',
    },
    {
      field: 'description',
      label: trans('designer.dataSourceDialog.descriptionLabel'),
      props: {
        placeholder: trans('designer.dataSourceDialog.descriptionPlaceholder'),
      },
      type: 'input',
    },
  ]
})

const footerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'close',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })] },
      text: trans('designer.dataSourceDialog.closeButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      disabled:
        !draft.value ||
        (editingKey.value !== null && draftSnapshot.value === savedDraft.value),
      id: 'save',
      slots: {
        icon: () => [
          h(Icon, {
            class: 'h-3.5 w-3.5',
            name: editingKey.value === null ? 'plus' : 'check',
          }),
        ],
      },
      text: trans(
        editingKey.value === null
          ? 'designer.dataSourceDialog.createButton'
          : 'designer.dataSourceDialog.saveButton',
      ),
      theme: 'primary',
    },
  ]
})

function selectSource(key: string): void {
  const source = store.dataSource.get(key)
  if (!source) {
    return
  }
  activeTab.value = 'basic'
  editingKey.value = key
  draft.value = JSON.parse(JSON.stringify(source)) as DataSource
  sampleJson.value =
    source.sampleData === undefined
      ? ''
      : JSON.stringify(source.sampleData, null, 2)
  sampleErrorKey.value = ''
  sampleErrorDetail.value = ''
  keyTouched.value = false
  savedDraft.value = draftSnapshot.value
}

function createSource(): void {
  activeTab.value = 'basic'
  editingKey.value = null
  draft.value = {
    description: '',
    key: '',
    label: '',
    schema: [{ name: 'field1', type: 'string' }],
  }
  sampleJson.value = ''
  sampleErrorKey.value = ''
  sampleErrorDetail.value = ''
  keyTouched.value = false
  savedDraft.value = ''
}

/** 示例 JSON → 推断 schema（数组 / 对象 / 标量均可） */
function inferFromSample(): void {
  if (!draft.value) {
    return
  }
  sampleErrorKey.value = ''
  const text = sampleJson.value.trim()
  if (!text) {
    sampleErrorKey.value = 'designer.dataSourceDialog.emptySampleMessage'
    return
  }
  try {
    const parsed = JSON.parse(text) as unknown
    draft.value.schema = inferSchemaFromValue(parsed)
    // 引导流：生成成功后跳到数据结构 tab 检查 / 微调
    activeTab.value = 'schema'
    store.ui.toast(
      trans('designer.dataSourceDialog.schemaGeneratedMessage'),
      'success',
    )
  } catch (error) {
    sampleErrorKey.value = 'designer.dataSourceDialog.jsonParseFailedMessage'
    sampleErrorDetail.value = error instanceof Error ? error.message : ''
  }
}

function save(): void {
  if (!draft.value) {
    return
  }
  keyTouched.value = true
  if (keyErrorKey.value) {
    activeTab.value = 'basic'
    return
  }
  let sampleData: unknown
  const text = sampleJson.value.trim()
  if (text) {
    try {
      sampleData = JSON.parse(text) as unknown
      sampleErrorKey.value = ''
    } catch {
      sampleErrorKey.value = 'designer.dataSourceDialog.invalidSampleMessage'
      sampleErrorDetail.value = ''
      activeTab.value = 'sample'
      return
    }
  }
  const source: DataSource = {
    description: draft.value.description?.trim() || undefined,
    key: draft.value.key.trim(),
    label: draft.value.label.trim() || draft.value.key.trim(),
    sampleData,
    schema: JSON.parse(
      JSON.stringify(draft.value.schema),
    ) as DataSource['schema'],
  }
  const isCreating = editingKey.value === null
  store.dataSource.upsert(source, editingKey.value ?? source.key)
  editingKey.value = source.key
  draft.value = JSON.parse(JSON.stringify(source)) as DataSource
  savedDraft.value = draftSnapshot.value
  store.ui.toast(
    trans(
      isCreating
        ? 'designer.dataSourceDialog.sourceCreatedMessage'
        : 'designer.dataSourceDialog.sourceSavedMessage',
      {
        sourceName: source.label,
      },
    ),
    'success',
  )
}

function removeSource(): void {
  if (!pendingRemoval.value) {
    return
  }
  store.dataSource.remove(pendingRemoval.value.key)
  pendingRemoval.value = null
  editingKey.value = null
  draft.value = null
  sampleJson.value = ''
  if (sources.value.length > 0) {
    selectSource(sources.value[0].key)
  }
  store.ui.toast(
    trans('designer.dataSourceDialog.sourceDeletedMessage'),
    'success',
  )
}

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'close') {
    store.ui.closeDialog()
  } else if (context.id === 'save') {
    save()
  }
}

watch(
  () => {
    return store.ui.activeDialog.name
  },
  (name) => {
    pendingRemoval.value = null
    if (name !== 'datasource') {
      return
    }
    editingKey.value = null
    draft.value = null
    sampleJson.value = ''
    sampleErrorKey.value = ''
    if (sources.value.length > 0) {
      selectSource(sources.value[0].key)
    }
  },
  { immediate: true },
)
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'datasource'"
    :title="trans('designer.dataSourceDialog.dialogTitle')"
    :width="760"
    :height="600"
    :body-padding="false"
    @close="store.ui.closeDialog()"
  >
    <template #header>
      <icon name="database" class="h-4 w-4 text-accent" />
      <span class="text-[12px] text-ink">
        {{ trans('designer.dataSourceDialog.dialogTitle') }}
      </span>
      <span class="text-[10px] text-ink-dim">
        {{ trans('designer.dataSourceDialog.templateScopeHint') }}
      </span>
    </template>

    <div class="flex min-h-0 flex-1">
      <!-- 左：数据源列表 -->
      <div
        class="flex w-[28%] max-w-[200px] shrink-0 flex-col border-r border-edge bg-panel-2"
      >
        <div class="min-h-0 flex-1 overflow-y-auto p-2">
          <button
            v-for="source in sources"
            :key="source.key"
            type="button"
            class="mb-1 flex w-full flex-col items-start rounded-sm px-2 py-1.5 text-left"
            :class="
              editingKey === source.key
                ? 'bg-accent/15 text-accent'
                : 'text-ink hover:bg-panel-3'
            "
            @click="selectSource(source.key)"
          >
            <span class="flex items-center gap-1.5 text-[11px]">
              <icon name="database" class="h-3.5 w-3.5 shrink-0" />
              {{ source.label || source.key }}
            </span>
            <span class="text-[10px] text-ink-dim/70">
              {{ source.key }}
              <span
                v-if="source.schema.some((field) => field.type === 'array')"
                class="text-accent/80"
              >
                {{ trans('designer.dataSourceDialog.containsArrayBadge') }}
              </span>
            </span>
          </button>
          <hint-text v-if="sources.length === 0" class="px-2 py-3" size="md">
            {{ trans('designer.dataSourceDialog.noSourcesMessage') }}
          </hint-text>
        </div>
        <div class="border-t border-edge p-2">
          <t-button
            block
            variant="outline"
            :title="trans('designer.dataSourceDialog.createSourceTitle')"
            @click="createSource"
          >
            <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
            {{ trans('designer.dataSourceDialog.createSourceButton') }}
          </t-button>
        </div>
      </div>

      <!-- 右：tab 编辑区（基础信息 / 数据结构 / 示例数据），各面板独立滚动 -->
      <div v-if="draft" class="flex min-w-0 flex-1 flex-col">
        <div class="flex items-center gap-2 border-b border-edge px-3 py-2">
          <span class="min-w-0 flex-1 truncate text-[12px] text-ink">
            {{
              editingSource
                ? editingSource.label || editingSource.key
                : trans('designer.dataSourceDialog.createSourceTitle')
            }}
          </span>
          <t-button
            v-if="editingSource"
            theme="danger"
            variant="text"
            shape="square"
            :aria-label="
              trans('designer.dataSourceDialog.deleteSourceLabel', {
                sourceName: editingSource.label || editingSource.key,
              })
            "
            :title="
              trans('designer.dataSourceDialog.deleteSourceLabel', {
                sourceName: editingSource.label || editingSource.key,
              })
            "
            @click="pendingRemoval = editingSource"
          >
            <template #icon>
              <icon name="trash" class="h-3.5 w-3.5" />
            </template>
          </t-button>
        </div>
        <div
          role="status"
          class="border-b border-edge px-3 py-2 text-[12px] text-accent"
        >
          {{ trans(statusKey) }}
        </div>
        <dialog-tabs v-model="activeTab" class="min-h-0 flex-1">
          <t-tab-panel
            value="basic"
            :label="trans('designer.dataSourceDialog.basicInfoTab')"
          >
            <div class="h-full overflow-y-auto px-3 py-3">
              <designer-form v-model="sourceValues" :schema="sourceSchema" />
            </div>
          </t-tab-panel>
          <t-tab-panel
            value="schema"
            :label="trans('designer.dataSourceDialog.schemaTab')"
          >
            <div class="h-full overflow-y-auto">
              <form-block
                :hint="trans('designer.dataSourceDialog.schemaHint')"
                :title="trans('designer.dataSourceDialog.schemaLabel')"
              >
                <schema-tree-editor v-model:fields="draft.schema" />
              </form-block>
            </div>
          </t-tab-panel>
          <t-tab-panel
            value="sample"
            :label="trans('designer.dataSourceDialog.sampleTab')"
          >
            <div class="h-full overflow-y-auto px-3 py-3">
              <designer-field
                :label="trans('designer.dataSourceDialog.sampleDataLabel')"
                :validate-status="sampleErrorKey ? 'error' : undefined"
                :tips="
                  sampleErrorKey
                    ? trans(sampleErrorKey, {
                        errorMessage:
                          sampleErrorDetail ||
                          trans(
                            'designer.dataSourceDialog.invalidFormatMessage',
                          ),
                      })
                    : ''
                "
              >
                <t-textarea
                  v-model="sampleJson"
                  :autosize="jsonAutosize"
                  :placeholder="
                    trans('designer.dataSourceDialog.sampleDataPlaceholder')
                  "
                  :spellcheck="false"
                />
                <template #actions>
                  <t-button variant="outline" @click="inferFromSample">
                    <template #icon>
                      <icon name="table" class="h-3.5 w-3.5" />
                    </template>
                    {{
                      trans('designer.dataSourceDialog.generateSchemaButton')
                    }}
                  </t-button>
                </template>
              </designer-field>
            </div>
          </t-tab-panel>
        </dialog-tabs>
      </div>
      <div
        v-else
        class="flex min-w-0 flex-1 items-center justify-center text-[12px] text-ink-dim"
      >
        {{ trans('designer.dataSourceDialog.noSelectionMessage') }}
      </div>
    </div>

    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
  <base-dialog
    v-if="pendingRemoval"
    :visible="true"
    :title="trans('designer.dataSourceDialog.deleteConfirmTitle')"
    :width="380"
    :confirm-btn="{
      content: trans('designer.dataSourceDialog.deleteButton'),
      theme: 'danger',
    }"
    @confirm="removeSource"
    @close="pendingRemoval = null"
    @cancel="pendingRemoval = null"
  >
    {{
      trans('designer.dataSourceDialog.deleteConfirmMessage', {
        sourceName: pendingRemoval.label || pendingRemoval.key,
      })
    }}
  </base-dialog>
</template>
