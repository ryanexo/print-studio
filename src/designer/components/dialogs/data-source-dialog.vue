<script setup lang="ts">
import { computed, ref, watch } from 'vue'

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

const jsonAutosize = { maxRows: 16, minRows: 7 }
const store = useEditorContext().store()

/** 右侧编辑区 tab：基础信息 / 数据结构 / 示例数据 */
type DataSourceTab = 'basic' | 'sample' | 'schema'

const sources = computed<DataSource[]>(function () {
  return store.dataSource.list
})
const activeTab = ref<DataSourceTab>('basic')
const editingKey = ref<null | string>(null)
const draft = ref<DataSource | null>(null)
const sampleJson = ref('')
const sampleErrorKey = ref('')
const sampleErrorDetail = ref('')
const schemaDirty = ref(false)

const keyErrorKey = computed(function () {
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

const sourceSchema = computed<SFormSchema>(function () {
  return [
    {
      field: 'key',
      itemProps: {
        tips: keyErrorKey.value
          ? trans(keyErrorKey.value, { sourceKey: draft.value?.key.trim() })
          : '',
      },
      label: trans('designer.dataSourceDialog.keyLabel'),
      props: {
        placeholder: trans('designer.dataSourceDialog.keyPlaceholder'),
        spellcheck: false,
      },
      status: keyErrorKey.value ? 'error' : undefined,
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

function setSchemaDirty(dirty: boolean): void {
  schemaDirty.value = dirty
}

watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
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
  setSchemaDirty(false)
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
    setSchemaDirty(true)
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
  if (keyErrorKey.value) {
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
  store.dataSource.upsert(source)
  editingKey.value = source.key
  store.ui.toast(
    trans('designer.dataSourceDialog.sourceSavedMessage', {
      sourceName: source.label,
    }),
    'success',
  )
}

function removeSource(): void {
  if (!draft.value || editingKey.value === null) {
    return
  }
  store.dataSource.remove(editingKey.value)
  editingKey.value = null
  draft.value = null
  sampleJson.value = ''
  store.ui.toast(trans('designer.dataSourceDialog.sourceDeletedMessage'))
}

const footerActions = computed<ActionProps[]>(function () {
  return [
    {
      disabled: editingKey.value === null,
      id: 'remove',
      text: trans('designer.dataSourceDialog.deleteButton'),
      theme: 'danger',
      variant: 'outline',
    },
    {
      id: 'save',
      text: trans('designer.dataSourceDialog.saveButton'),
      theme: 'primary',
    },
  ]
})

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'remove') {
    removeSource()
  } else if (context.id === 'save') {
    save()
  }
}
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
            <span class="text-[11px]">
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
            {{ trans('designer.dataSourceDialog.createSourceButton') }}
          </t-button>
        </div>
      </div>

      <!-- 右：tab 编辑区（基础信息 / 数据结构 / 示例数据），各面板独立滚动 -->
      <dialog-tabs v-if="draft" v-model="activeTab" class="min-w-0 flex-1">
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
              <schema-tree-editor
                v-model:fields="draft.schema"
                @change="setSchemaDirty(true)"
              />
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
                        trans('designer.dataSourceDialog.invalidFormatMessage'),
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
                  {{ trans('designer.dataSourceDialog.generateSchemaButton') }}
                </t-button>
              </template>
            </designer-field>
          </div>
        </t-tab-panel>
      </dialog-tabs>
      <div
        v-else
        class="flex min-w-0 flex-1 items-center justify-center text-[12px] text-ink-dim"
      >
        {{ trans('designer.dataSourceDialog.noSelectionMessage') }}
      </div>
    </div>

    <!-- 保存 / 删除常驻底部，不随内容滚动 -->
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
