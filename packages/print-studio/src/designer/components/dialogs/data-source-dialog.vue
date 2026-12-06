<script setup lang="ts">
import { cloneDeep } from 'es-toolkit'
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'
import type { DataSource, DataSourceField } from '../../../core/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  hasSchemaFields,
  inferSourceSchema,
  isValidSourceKey,
} from '../../../core/data-source'
import { sourceContainsCollection } from '../../../core/data-source-path'
import { SCHEMA_FIELD_TYPES } from '../../../core/types'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import FieldTree from '../binding/field-tree.vue'
import SchemaTreeEditor from '../binding/schema-tree-editor.vue'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import DialogTabs from '../ui/dialog-tabs.vue'
import EmptyState from '../ui/empty-state.vue'
import FormBlock from '../ui/form-block.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'
import { useDataSourceSample } from './use-data-source-sample'

type DataSourceTab = 'basic' | 'preview' | 'sample' | 'schema'

const bem = useClassPrefix()
const jsonAutosize = { maxRows: 12, minRows: 6 }
const ctx = useEditorContext()
const store = ctx.store()

const sources = computed<DataSource[]>(() => {
  return store.dataSource.list
})
const activeTab = ref<DataSourceTab>('basic')
const editingKey = ref<null | string>(null)
const draft = ref<DataSource | null>(null)
const {
  clearSampleFeedback,
  generateSample: generateDraftSample,
  parseSample,
  previewJson,
  resetSample,
  sampleErrorDetail,
  sampleErrorKey,
  sampleFeedback,
  sampleJson,
  validateSample,
} = useDataSourceSample({
  source: () => draft.value,
})
const statusVisible = ref(true)
const savedInCurrentDraft = ref(false)
const keyTouched = ref(false)
const savedDraft = ref('')
const pendingRemoval = ref<DataSource | null>(null)
const pendingReset = ref(false)
const search = ref('')
const pendingTransition = ref<(() => void) | null>(null)
const pendingReplacement = ref<(() => void) | null>(null)
const filteredSources = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return sources.value.filter((source) => {
    return `${source.label} ${source.key} ${source.description ?? ''}`
      .toLocaleLowerCase()
      .includes(query)
  })
})
const editingSource = computed(() => {
  return store.dataSource.get(editingKey.value ?? '')
})
const draftSnapshot = computed(() => {
  const source = draft.value
  return JSON.stringify([
    source && { ...source, description: source.description || undefined },
    sampleJson.value,
  ])
})
const isDirty = computed(() => {
  return draft.value !== null && draftSnapshot.value !== savedDraft.value
})
const canEditSchema = computed(() => {
  return draft.value !== null && hasSchemaFields(draft.value.type)
})
const draftFields = computed<DataSourceField[]>({
  get() {
    return draft.value?.schema ?? []
  },
  set(fields) {
    if (draft.value && canEditSchema.value) {
      draft.value.schema = fields
    }
  },
})
const previewSource = computed(() => {
  if (!draft.value) {
    return undefined
  }
  return { ...draft.value, key: draft.value.key.trim() || 'data' }
})
const draftStatus = computed<
  | undefined
  | {
      messageKey: string
      theme: 'info' | 'success' | 'warning'
    }
>(() => {
  if (editingKey.value === null) {
    return {
      messageKey: 'designer.dataSourceDialog.newDraftHint',
      theme: 'info',
    }
  }

  if (isDirty.value) {
    return {
      messageKey: 'designer.dataSourceDialog.unsavedHint',
      theme: 'warning',
    }
  }

  if (savedInCurrentDraft.value) {
    return {
      messageKey: 'designer.dataSourceDialog.savedHint',
      theme: 'success',
    }
  }

  return undefined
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
      type: draft.value?.type,
    }
  },
  set(values) {
    if (!draft.value) {
      return
    }
    draft.value.key = String(values.key ?? '')
    draft.value.label = String(values.label ?? '')
    draft.value.description = String(values.description ?? '')
    const type = SCHEMA_FIELD_TYPES.find((type) => type === values.type)
    if (type) {
      draft.value.type = type
    }
  },
})

const sourceTypeOptions = computed(() => {
  return SCHEMA_FIELD_TYPES.map((type) => {
    return {
      label: trans(`designer.schemaTreeEditor.${type}Type`),
      value: type,
    }
  })
})

const sourceSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'type',
      label: trans('designer.dataSourceDialog.typeLabel'),
      props: {
        options: sourceTypeOptions.value,
      },
      type: 'select',
    },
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
  const actions: ActionProps[] = [
    {
      id: 'close',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })] },
      text: trans('designer.dataSourceDialog.closeButton'),
      theme: 'default',
      variant: 'outline',
    },
  ]
  if (!draft.value) {
    return actions
  }
  actions.push({
    disabled: editingKey.value !== null && !isDirty.value,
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
  })
  return actions
})

function requestTransition(action: () => void): void {
  if (isDirty.value) {
    pendingTransition.value = action
    return
  }
  action()
}

function continueTransition(shouldSave: boolean): void {
  const action = pendingTransition.value
  pendingTransition.value = null
  if (shouldSave && !save()) {
    return
  }
  action?.()
}

function requestClose(): void {
  requestTransition(() => store.ui.closeDialog())
}

function beforeClose(): boolean {
  if (isDirty.value) {
    requestClose()
    return false
  }
  return true
}

function requestSelection(key: string): void {
  if (editingKey.value === key) {
    return
  }
  requestTransition(() => selectSource(key))
}

function requestCreation(): void {
  requestTransition(createSource)
}

function duplicateSource(): void {
  requestTransition(() => {
    const source = editingSource.value
    if (!source) {
      return
    }
    let suffix = 1
    let key = `${source.key}_copy`
    while (store.dataSource.has(key)) {
      key = `${source.key}_copy${suffix++}`
    }
    createSource()
    draft.value = JSON.parse(JSON.stringify(source)) as DataSource
    draft.value.key = key
    draft.value.label = trans('designer.dataSourceDialog.copyName', {
      sourceName: source.label || source.key,
    })
    resetSample(source.sampleData)
  })
}

function resetDraft(): void {
  const key = editingKey.value
  if (key !== null) {
    selectSource(key)
  } else {
    createSource()
  }
  pendingReset.value = false
}

function selectSource(key: string): void {
  const source = store.dataSource.get(key)
  if (!source) {
    return
  }
  statusVisible.value = true
  savedInCurrentDraft.value = false
  activeTab.value = 'basic'
  editingKey.value = key
  draft.value = JSON.parse(JSON.stringify(source)) as DataSource
  resetSample(source.sampleData)
  keyTouched.value = false
  savedDraft.value = draftSnapshot.value
}

function createSource(): void {
  statusVisible.value = true
  savedInCurrentDraft.value = false
  activeTab.value = 'basic'
  editingKey.value = null
  draft.value = {
    description: '',
    key: '',
    label: '',
    schema: [{ name: 'field1', type: 'string' }],
    type: 'object',
  }
  resetSample()
  keyTouched.value = false
  savedDraft.value = draftSnapshot.value
}

function requestReplacement(action: () => void, hasContent: boolean): void {
  if (hasContent) {
    pendingReplacement.value = action
    return
  }
  action()
}

function confirmReplacement(): void {
  const action = pendingReplacement.value
  pendingReplacement.value = null
  action?.()
}

function inferFromSample(): void {
  const parsed = parseSample()
  if (!draft.value || !parsed) {
    return
  }
  const schema = inferSourceSchema(parsed.value)
  requestReplacement(
    () => applyInferredSchema(schema),
    Boolean(draft.value.schema?.length) || schema.type !== draft.value.type,
  )
}

function applyInferredSchema(
  schema: Pick<DataSource, 'schema' | 'type'>,
): void {
  if (!draft.value) {
    return
  }

  Object.assign(draft.value, schema)
  activeTab.value = canEditSchema.value ? 'schema' : 'basic'
  store.ui.toast(
    trans('designer.dataSourceDialog.schemaGeneratedMessage'),
    'success',
  )
}

function applySchemaFromSample(): void {
  const parsed = parseSample()
  if (parsed) {
    applyInferredSchema(inferSourceSchema(parsed.value))
  }
}

function generateSample(): void {
  requestReplacement(generateDraftSample, Boolean(sampleJson.value.trim()))
}

function save(): boolean {
  if (!draft.value) {
    return false
  }
  if (editingKey.value !== null && !isDirty.value) {
    return true
  }
  keyTouched.value = true
  if (keyErrorKey.value) {
    activeTab.value = 'basic'
    return false
  }
  let sampleData: unknown
  const text = sampleJson.value.trim()
  if (text) {
    const parsed = parseSample()
    if (!parsed) {
      sampleErrorKey.value = 'designer.dataSourceDialog.invalidSampleMessage'
      activeTab.value = 'sample'
      return false
    }
    sampleData = parsed.value
  }
  const source: DataSource = {
    description: draft.value.description?.trim() || undefined,
    key: draft.value.key.trim(),
    label: draft.value.label.trim() || draft.value.key.trim(),
    sampleData,
    type: draft.value.type,
  }
  if (canEditSchema.value && draft.value.schema) {
    source.schema = cloneDeep(draft.value.schema)
  }
  const isCreating = editingKey.value === null
  ctx.commands.invoke(
    'dataSource.upsert',
    source,
    editingKey.value ?? source.key,
  )
  editingKey.value = source.key
  draft.value = cloneDeep(source)
  savedDraft.value = draftSnapshot.value
  savedInCurrentDraft.value = true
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
  return true
}

function removeSource(): void {
  if (!pendingRemoval.value) {
    return
  }
  ctx.commands.invoke('dataSource.remove', pendingRemoval.value.key)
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
    requestClose()
  } else if (context.id === 'save') {
    save()
  }
}

useRestoredUiState('dataSource', (state) => {
  if (!state || store.ui.activeDialog.name !== 'datasource') {
    return
  }

  createSource()
  draft.value = cloneDeep(state.draft)
  sampleJson.value = state.sampleJson
  activeTab.value = state.tab
  if (state.saved) {
    editingKey.value = state.draft.key
    savedDraft.value = draftSnapshot.value
    savedInCurrentDraft.value = true
  }
  pendingReplacement.value = state.replacement ? applySchemaFromSample : null
})

watch(
  () => draftStatus.value?.messageKey,
  () => {
    statusVisible.value = true
  },
)

watch(isDirty, (dirty) => {
  if (dirty) {
    savedInCurrentDraft.value = false
  }
})

watch(
  () => {
    return store.ui.activeDialog.name
  },
  (name) => {
    pendingRemoval.value = null
    pendingReset.value = false
    pendingTransition.value = null
    pendingReplacement.value = null
    if (name !== 'datasource') {
      return
    }
    editingKey.value = null
    search.value = ''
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
    :key="store.ui.restoreRevision"
    :visible="store.ui.activeDialog.name === 'datasource'"
    :title="trans('designer.dataSourceDialog.dialogTitle')"
    :width="960"
    :height="660"
    :body-padding="false"
    :before-close="beforeClose"
    @close="requestClose"
  >
    <template #header>
      <icon name="database" class="h-4 w-4 text-accent" />
      <span class="text-xs text-ink">
        {{ trans('designer.dataSourceDialog.dialogTitle') }}
      </span>
    </template>

    <div class="flex min-h-0 flex-1" :class="bem('data-source-manager')">
      <div class="flex w-60 shrink-0 flex-col border-r border-edge bg-panel-2">
        <div class="space-y-3 border-b border-edge p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-ink">
              {{
                trans('designer.dataSourceDialog.sourceCount', {
                  count: sources.length,
                })
              }}
            </span>
            <t-button
              :variant="draft && editingKey === null ? 'base' : 'outline'"
              @click="requestCreation"
            >
              <template #icon>
                <icon name="plus" class="h-3.5 w-3.5" />
              </template>
              {{ trans('designer.dataSourceDialog.createSourceButton') }}
            </t-button>
          </div>
          <t-input
            v-model="search"
            clearable
            :aria-label="trans('designer.dataSourceDialog.searchPlaceholder')"
            :placeholder="trans('designer.dataSourceDialog.searchPlaceholder')"
          />
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-2">
          <div
            v-if="draft && editingKey === null"
            data-test-part="data-source-manager__draft"
            class="mb-1 flex w-full flex-col items-start gap-0.5 rounded-md border border-dashed border-accent/50 bg-accent/10 px-2 py-2 text-left text-accent"
            :class="bem('data-source-manager__draft')"
          >
            <span class="flex w-full min-w-0 items-center gap-1.5 text-xs">
              <icon name="database" class="h-3.5 w-3.5 shrink-0" />
              <span class="min-w-0 flex-1 truncate">
                {{
                  draft.label ||
                  draft.key ||
                  trans('designer.dataSourceDialog.untitledSource')
                }}
              </span>
              <span class="shrink-0 rounded bg-accent/10 px-1 text-caption">
                {{ trans('designer.dataSourceDialog.draftBadge') }}
              </span>
            </span>
            <span
              class="flex w-full min-w-0 items-center gap-2 pl-5 text-caption text-ink-dim"
            >
              <span class="min-w-0 flex-1 truncate font-mono">
                {{ draft.key || '—' }}
              </span>
              <span class="shrink-0">
                {{ trans(`designer.fieldTree.${draft.type}`) }}
              </span>
            </span>
          </div>
          <button
            v-for="source in filteredSources"
            :key="source.key"
            data-component="data-source-manager__source"
            type="button"
            class="mb-1 flex w-full flex-col items-start gap-0.5 rounded-md border px-2 py-2 text-left focus-visible:[outline:2px_solid_var(--color-accent)] focus-visible:[outline-offset:-2px]"
            :aria-pressed="editingKey === source.key"
            :class="[
              bem('data-source-manager__source'),
              editingKey === source.key
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-transparent text-ink hover:bg-panel-3',
            ]"
            @click="requestSelection(source.key)"
          >
            <span class="flex w-full items-center gap-1.5 text-xs">
              <icon name="database" class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">{{ source.label || source.key }}</span>
              <span
                v-if="editingKey === source.key && isDirty"
                class="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                :title="trans('designer.dataSourceDialog.unsavedHint')"
              ></span>
            </span>
            <span
              class="flex w-full min-w-0 items-center gap-2 pl-5 text-caption text-ink-dim"
            >
              <span
                class="min-w-0 flex-1 truncate font-mono"
                :title="source.key"
              >
                {{ source.key }}
              </span>
              <span class="shrink-0">
                {{ trans(`designer.fieldTree.${source.type}`) }}
              </span>
              <span
                v-if="
                  source.type === 'object' && sourceContainsCollection(source)
                "
                class="shrink-0 text-accent/80"
              >
                {{ trans('designer.dataSourceDialog.containsArrayBadge') }}
              </span>
            </span>
          </button>
          <empty-state
            v-if="sources.length === 0 && !draft"
            icon="database"
            :message="trans('designer.dataSourceDialog.noSourcesMessage')"
          />
          <empty-state
            v-else-if="sources.length > 0 && filteredSources.length === 0"
            icon="database"
            :message="trans('designer.dataSourceDialog.noSearchResults')"
          />
        </div>
      </div>

      <div v-if="draft" class="flex min-w-0 flex-1 flex-col">
        <div class="flex items-center gap-2 px-3 pt-3 pb-2">
          <div class="min-w-0 flex-1">
            <div class="mb-1 text-caption text-ink-dim">
              {{
                trans(
                  editingKey === null
                    ? 'designer.dataSourceDialog.createSourceTitle'
                    : 'designer.dataSourceDialog.editSourceTitle',
                )
              }}
            </div>
            <div class="truncate text-base font-semibold text-ink">
              {{
                draft.label ||
                draft.key ||
                trans(
                  editingKey === null
                    ? 'designer.dataSourceDialog.createSourceTitle'
                    : 'designer.dataSourceDialog.untitledSource',
                )
              }}
            </div>
          </div>
          <t-button
            :disabled="!isDirty"
            variant="text"
            @click="pendingReset = true"
          >
            {{ trans('designer.dataSourceDialog.resetButton') }}
          </t-button>
          <t-button
            v-if="editingSource"
            variant="outline"
            @click="duplicateSource"
          >
            <template #icon><icon name="copy" class="h-3.5 w-3.5" /></template>
            {{ trans('designer.dataSourceDialog.duplicateButton') }}
          </t-button>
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
        <div v-if="statusVisible && draftStatus" class="px-3 pb-2">
          <t-alert :theme="draftStatus.theme">
            <span role="status">{{ trans(draftStatus.messageKey) }}</span>
            <template #operation>
              <t-button
                :aria-label="
                  trans('designer.dataSourceDialog.dismissStatusButton')
                "
                shape="square"
                size="small"
                variant="text"
                @click="statusVisible = false"
              >
                <template #icon><icon name="close" /></template>
              </t-button>
            </template>
          </t-alert>
        </div>
        <dialog-tabs v-model="activeTab" class="min-h-0 flex-1">
          <t-tab-panel
            value="basic"
            :label="trans('designer.dataSourceDialog.basicInfoTab')"
          >
            <template #label>
              <span data-dialog-tab>
                {{ trans('designer.dataSourceDialog.basicInfoTab') }}
              </span>
            </template>
            <div class="flex h-full flex-col gap-4 overflow-y-auto px-3 py-3">
              <hint-text class="shrink-0">
                {{ trans('designer.dataSourceDialog.basicInfoHint') }}
              </hint-text>
              <div class="flex items-start gap-2">
                <designer-form
                  v-model="sourceValues"
                  class="min-w-0 flex-1"
                  :schema="sourceSchema"
                />
                <t-button
                  v-if="canEditSchema"
                  class="mt-1 shrink-0"
                  variant="outline"
                  size="small"
                  @click="activeTab = 'schema'"
                >
                  {{ trans('designer.dataSourceDialog.editSchemaButton') }}
                </t-button>
              </div>
              <div class="rounded-md border border-accent/30 bg-accent/5 p-3">
                <div class="flex items-start gap-2">
                  <icon
                    name="file"
                    class="mt-0.5 h-4 w-4 shrink-0 text-accent"
                  />
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-medium text-ink">
                      {{ trans('designer.dataSourceDialog.sampleEntryTitle') }}
                    </div>
                    <p class="mt-1 text-xs leading-relaxed text-ink-dim">
                      {{ trans('designer.dataSourceDialog.sampleDataPurpose') }}
                    </p>
                    <t-button
                      class="mt-2"
                      variant="outline"
                      size="small"
                      @click="activeTab = 'sample'"
                    >
                      {{ trans('designer.dataSourceDialog.pasteSampleButton') }}
                    </t-button>
                  </div>
                </div>
              </div>
            </div>
          </t-tab-panel>
          <t-tab-panel
            v-if="canEditSchema"
            value="schema"
            :label="trans('designer.dataSourceDialog.schemaTab')"
          >
            <template #label>
              <span data-dialog-tab>
                {{ trans('designer.dataSourceDialog.schemaTab') }}
              </span>
            </template>
            <div class="h-full overflow-y-auto">
              <form-block
                :title="trans('designer.dataSourceDialog.schemaLabel')"
              >
                <schema-tree-editor v-model:fields="draftFields" />
              </form-block>
            </div>
          </t-tab-panel>
          <t-tab-panel
            value="sample"
            :label="trans('designer.dataSourceDialog.sampleTab')"
          >
            <template #label>
              <span data-dialog-tab>
                {{ trans('designer.dataSourceDialog.sampleTab') }}
              </span>
            </template>
            <div class="h-full overflow-y-auto">
              <form-block
                :title="trans('designer.dataSourceDialog.sampleDataLabel')"
              >
                <hint-text class="mb-2">
                  {{ trans('designer.dataSourceDialog.sampleDataPurpose') }}
                </hint-text>
                <div class="mb-2 flex flex-wrap items-center gap-2">
                  <t-button variant="outline" @click="validateSample(false)">
                    {{ trans('designer.dataSourceDialog.validateButton') }}
                  </t-button>
                  <t-button variant="outline" @click="validateSample(true)">
                    {{ trans('designer.dataSourceDialog.formatButton') }}
                  </t-button>
                  <t-button variant="text" @click="generateSample">
                    {{
                      trans('designer.dataSourceDialog.generateSampleButton')
                    }}
                  </t-button>
                  <t-button variant="outline" @click="inferFromSample">
                    <template #icon>
                      <icon name="table" class="h-3.5 w-3.5" />
                    </template>
                    {{
                      trans('designer.dataSourceDialog.generateSchemaButton')
                    }}
                  </t-button>
                </div>
                <designer-field
                  :label-width="0"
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
                    :status="sampleErrorKey ? 'error' : undefined"
                    :aria-label="
                      trans('designer.dataSourceDialog.sampleDataLabel')
                    "
                    :autosize="jsonAutosize"
                    :placeholder="
                      trans('designer.dataSourceDialog.sampleDataPlaceholder')
                    "
                    :spellcheck="false"
                    @change="clearSampleFeedback"
                  />
                </designer-field>
                <p
                  v-if="sampleFeedback"
                  class="mt-2 text-xs text-accent"
                  aria-live="polite"
                >
                  {{ trans(sampleFeedback) }}
                </p>
              </form-block>
            </div>
          </t-tab-panel>
          <t-tab-panel
            value="preview"
            :label="trans('designer.dataSourceDialog.previewTab')"
          >
            <template #label>
              <span data-dialog-tab>
                {{ trans('designer.dataSourceDialog.previewTab') }}
              </span>
            </template>
            <div class="h-full overflow-y-auto text-xs">
              <p class="px-3 py-2 leading-relaxed text-ink-dim">
                {{ trans('designer.dataSourceDialog.previewHint') }}
              </p>
              <form-block
                :title="trans('designer.dataSourceDialog.bindingPathsLabel')"
              >
                <field-tree
                  v-if="draft.type !== 'object' || draftFields.length"
                  :key="editingKey ?? 'new'"
                  :source="previewSource"
                  compact
                />
                <hint-text v-else>
                  {{ trans('designer.dataSourceDialog.noFieldsHint') }}
                </hint-text>
              </form-block>
              <form-block
                :title="trans('designer.dataSourceDialog.inputPreviewLabel')"
              >
                <pre
                  class="overflow-auto rounded-md border border-edge bg-panel-2 p-3 text-compact leading-relaxed text-ink"
                  >{{ previewJson }}</pre>
              </form-block>
            </div>
          </t-tab-panel>
        </dialog-tabs>
      </div>
      <div
        v-else
        class="flex min-w-0 flex-1 flex-col items-center justify-center gap-4 px-12 text-center text-xs text-ink-dim"
      >
        <div class="rounded-2xl bg-accent/10 p-5 text-accent">
          <icon name="database" class="h-8 w-8" />
        </div>
        <div class="text-lg font-semibold text-ink">
          {{ trans('designer.dataSourceDialog.welcomeTitle') }}
        </div>
        <p class="max-w-85 leading-relaxed">
          {{ trans('designer.dataSourceDialog.welcomeHint') }}
        </p>
        <t-button @click="requestCreation">
          <template #icon><icon name="plus" class="h-3.5 w-3.5" /></template>
          {{ trans('designer.dataSourceDialog.createSourceTitle') }}
        </t-button>
      </div>
    </div>

    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
  <base-dialog
    v-if="pendingReset"
    :visible="true"
    :title="trans('designer.dataSourceDialog.resetButton')"
    :width="400"
    @confirm="resetDraft"
    @cancel="pendingReset = false"
    @close="pendingReset = false"
  >
    {{ trans('designer.dataSourceDialog.resetMessage') }}
  </base-dialog>
  <base-dialog
    v-if="pendingTransition"
    :visible="true"
    :title="trans('designer.dataSourceDialog.unsavedTitle')"
    :width="440"
    @close="pendingTransition = null"
  >
    {{ trans('designer.dataSourceDialog.unsavedMessage') }}
    <template #footer>
      <t-button variant="text" @click="pendingTransition = null">
        {{ trans('designer.dataSourceDialog.keepEditingButton') }}
      </t-button>
      <t-button variant="outline" @click="continueTransition(false)">
        {{ trans('designer.dataSourceDialog.discardButton') }}
      </t-button>
      <t-button @click="continueTransition(true)">
        {{ trans('designer.dataSourceDialog.saveContinueButton') }}
      </t-button>
    </template>
  </base-dialog>
  <base-dialog
    v-if="pendingReplacement"
    :visible="true"
    :title="trans('designer.dataSourceDialog.replaceTitle')"
    :width="400"
    @confirm="confirmReplacement"
    @cancel="pendingReplacement = null"
    @close="pendingReplacement = null"
  >
    {{ trans('designer.dataSourceDialog.replaceMessage') }}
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

<style scoped>
[data-component='data-source-manager__source'] {
  transition:
    background-color 150ms,
    border-color 150ms;
}
</style>
