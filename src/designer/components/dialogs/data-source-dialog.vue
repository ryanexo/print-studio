<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { DataSource } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { inferSchemaFromValue, isValidSourceKey } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'
import SchemaTreeEditor from '../binding/schema-tree-editor.vue'

const store = useEditorContext().store()

const sources = computed<DataSource[]>(function () {
  return store.dataSource.list
})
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
  editingKey.value = key
  draft.value = JSON.parse(JSON.stringify(source)) as DataSource
  sampleJson.value =
    source.sampleData === undefined
      ? ''
      : JSON.stringify(source.sampleData, null, 2)
  sampleErrorKey.value = ''
  schemaDirty.value = false
}

function createSource(): void {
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
    schemaDirty.value = true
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
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'datasource'"
    :title="trans('designer.dataSourceDialog.dialogTitle')"
    :width="760"
    :height="600"
    :body-padding="false"
    :footer="false"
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
          <p
            v-if="sources.length === 0"
            class="px-2 py-3 text-[11px] leading-5 text-ink-dim"
          >
            {{ trans('designer.dataSourceDialog.noSourcesMessage') }}
          </p>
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

      <!-- 右：编辑表单 -->
      <div
        v-if="draft"
        class="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 py-3"
      >
        <div class="mb-3 flex flex-wrap items-center gap-3">
          <label
            class="flex min-w-0 flex-1 basis-[180px] items-center gap-1 text-[11px]"
          >
            <span class="w-[52px] text-right text-ink-dim">
              {{ trans('designer.dataSourceDialog.keyLabel') }}
            </span>
            <input
              v-model="draft.key"
              type="text"
              class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1.5 py-1 font-mono text-[11px] text-ink outline-none focus:border-accent"
              :placeholder="trans('designer.dataSourceDialog.keyPlaceholder')"
              spellcheck="false"
            />
          </label>
          <label
            class="flex min-w-0 flex-1 basis-[180px] items-center gap-1 text-[11px]"
          >
            <span class="w-[52px] text-right text-ink-dim">
              {{ trans('designer.dataSourceDialog.nameLabel') }}
            </span>
            <input
              v-model="draft.label"
              type="text"
              class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-[11px] text-ink outline-none focus:border-accent"
              :placeholder="trans('designer.dataSourceDialog.namePlaceholder')"
            />
          </label>
        </div>
        <p v-if="keyErrorKey" class="mb-2 text-[11px] text-danger">
          {{ trans(keyErrorKey, { sourceKey: draft.key.trim() }) }}
        </p>

        <label class="mb-3 flex items-start gap-1 text-[11px]">
          <span class="w-[52px] shrink-0 pt-1 text-right text-ink-dim">
            {{ trans('designer.dataSourceDialog.descriptionLabel') }}
          </span>
          <input
            v-model="draft.description"
            type="text"
            class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-[11px] text-ink outline-none focus:border-accent"
            :placeholder="
              trans('designer.dataSourceDialog.descriptionPlaceholder')
            "
          />
        </label>

        <div class="mb-1 text-[11px] font-medium text-ink">
          {{ trans('designer.dataSourceDialog.schemaLabel') }}
        </div>
        <p class="mb-2 text-[10px] leading-4 text-ink-dim/70">
          {{ trans('designer.dataSourceDialog.schemaHint') }}
        </p>
        <schema-tree-editor
          v-model:fields="draft.schema"
          @change="schemaDirty = true"
        />

        <div class="mb-1 mt-4 flex items-center gap-2">
          <span class="text-[11px] font-medium text-ink">
            {{ trans('designer.dataSourceDialog.sampleDataLabel') }}
          </span>
          <t-button variant="outline" @click="inferFromSample">
            {{ trans('designer.dataSourceDialog.generateSchemaButton') }}
          </t-button>
          <div class="flex-1"></div>
        </div>
        <textarea
          v-model="sampleJson"
          class="h-[150px] w-full resize-y rounded-sm border border-edge bg-panel-3 p-2 font-mono text-[11px] leading-5 text-ink outline-none focus:border-accent"
          :placeholder="
            trans('designer.dataSourceDialog.sampleDataPlaceholder')
          "
          spellcheck="false"
        ></textarea>
        <p v-if="sampleErrorKey" class="mt-1 text-[11px] text-danger">
          {{
            trans(sampleErrorKey, {
              errorMessage:
                sampleErrorDetail ||
                trans('designer.dataSourceDialog.invalidFormatMessage'),
            })
          }}
        </p>

        <div class="mt-4 flex items-center justify-end gap-2 pb-1">
          <t-button
            theme="danger"
            variant="outline"
            :disabled="editingKey === null"
            @click="removeSource"
          >
            {{ trans('designer.dataSourceDialog.deleteButton') }}
          </t-button>
          <t-button theme="primary" @click="save">
            {{ trans('designer.dataSourceDialog.saveButton') }}
          </t-button>
        </div>
      </div>
      <div
        v-else
        class="flex min-w-0 flex-1 items-center justify-center text-[12px] text-ink-dim"
      >
        {{ trans('designer.dataSourceDialog.noSelectionMessage') }}
      </div>
    </div>
  </base-dialog>
</template>
