<script setup lang="ts">
/**
 * 元素设置弹窗：与属性面板共用 Schema 字段，支持预览、重置及确认修改。
 */
import { isEqual } from 'es-toolkit'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '../../../components/s-form'
import type { ElementNode, InspectorSection } from '../../../core/types'
import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import {
  getBatchInspectorSections,
  getContextInspectorSections,
  getVisibleInspectorSections,
} from '../../../core/inspector'
import { resolvePageExtensionNode } from '../../../core/page-extensions'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import { provideInspectorLayout } from '../../context/inspector-layout'
import { useElementDefinition } from '../../context/use-element-definition'
import DesignerForm from '../forms/designer-form.vue'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import { transformFieldsFor } from '../panels/transform-fields'
import DialogTabs from '../ui/dialog-tabs.vue'
import FormBlock from '../ui/form-block.vue'
import Icon from '../ui/icon.vue'
import {
  BASIC_TAB_VALUE,
  groupInspectorSections,
  inspectorSectionGroupName,
} from './element-settings'
import ElementSettingsWorkspace from './element-settings-workspace.vue'

const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, confirm, isActive } = useDialogSession(
  'element',
  () => props.session,
)

const nodes = computed<ElementNode[]>(() => {
  if (!props.session && !isActive.value) {
    return []
  }

  let ids = store.selection.ids
  if (props.session?.elementIds?.length) {
    ids = props.session.elementIds
  } else if (props.session?.elementId) {
    ids = [props.session.elementId]
  }

  return store.element.getMany(ids).map((selected) => {
    return resolvePageExtensionNode(store.document.data, selected, ctx.elements)
  })
})
const node = computed(() => nodes.value[0] ?? null)
const isBatch = computed(() => nodes.value.length > 1)
const definition = useElementDefinition(() => {
  return node.value?.type
})
const workspaceLayout = computed(() => {
  return (
    !isBatch.value && definition.value?.settingsDialog?.layout === 'workspace'
  )
})

const nameValues = ref<SFormValues>({ name: '' })
const activeTab = ref(BASIC_TAB_VALUE)
const nameSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'name',
      label: trans('designer.elementDialog.nameLabel'),
      props: {
        placeholder: trans('designer.elementDialog.namePlaceholder'),
      },
      type: 'input',
    },
  ]
})
let previewStarted = false

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(() => {
  return transformFieldsFor(definition.value).filter((field) => {
    return !isBatch.value || field.batchEditable
  })
})

const sections = computed<InspectorSection[]>((previous) => {
  if (!node.value) {
    return []
  }

  const selectionSections = nodes.value.map((selected) => {
    const contextSections = getContextInspectorSections(
      definition.value?.inspectorSections ?? [],
      store.document.data,
      selected,
      ctx.elements,
    )

    return isBatch.value
      ? getBatchInspectorSections(contextSections, selected)
      : getVisibleInspectorSections(contextSections, selected)
  })
  const nextSections = selectionSections[0]
    .map((section) => {
      return {
        ...section,
        fields: section.fields.filter((field) => {
          return selectionSections.every((sections) => {
            return sections.some((candidateSection) => {
              return (
                inspectorSectionGroupName(candidateSection) ===
                  inspectorSectionGroupName(section) &&
                candidateSection.title === section.title &&
                candidateSection.fields.some((candidateField) => {
                  return (
                    candidateField.key === field.key &&
                    candidateField.type === field.type
                  )
                })
              )
            })
          })
        }),
      }
    })
    .filter((section) => section.fields.length > 0)

  return previous && isEqual(previous, nextSections) ? previous : nextSections
})

const tabGroups = computed(() => groupInspectorSections(sections.value))

function updateName(values: SFormValues): void {
  nameValues.value = values
  if (node.value) {
    ctx.commands.invoke(
      'element.setName',
      node.value.id,
      String(values.name ?? ''),
    )
  }
}

function finishPreview(keep: boolean): void {
  if (!previewStarted) {
    return
  }
  previewStarted = false
  store.document.finishPreview(keep)
}

function resetPreview(): void {
  store.document.resetPreview()
}

function cancelDialog(): void {
  if (!isActive.value) {
    return
  }
  finishPreview(false)
  cancel()
}

function confirmDialog(): void {
  if (!isActive.value) {
    return
  }
  store.history.commit()
  finishPreview(true)
  confirm()
}

// 弹窗为宽容器：复合属性控件（如表格）据此切换宽版布局
provideInspectorLayout('wide')

useRestoredUiState('tab', (tab) => {
  if (isActive.value && tab !== undefined) {
    activeTab.value = tab
  }
})

watch(
  () => {
    if (props.session) {
      return store.ui.dialogSessions('element').some((session) => {
        return session.id === props.session?.id
      })
    }
    return isActive.value
  },
  (exists) => {
    if (exists && !previewStarted) {
      store.document.beginPreview()
      previewStarted = true
    } else if (!exists) {
      finishPreview(false)
    }
  },
  { flush: 'sync', immediate: true },
)

watch(
  () => {
    return node.value?.name
  },
  (name) => {
    nameValues.value = { name: name ?? '' }
  },
  { immediate: true },
)

// 选中元素被删除 / 取消选择时自动关闭，避免悬空编辑
watch(
  [nodes, isActive, () => store.selection.ids],
  ([value, active]) => {
    if (
      active &&
      (!value.length ||
        !store.selection.sameType ||
        value.length !== store.selection.nodes.length ||
        value.some((selected) => !store.selection.has(selected.id)))
    ) {
      cancel()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  finishPreview(false)
})
</script>

<template>
  <base-dialog
    :key="store.ui.restoreRevision"
    :visible="isActive && !!node"
    :title="isBatch ? trans('designer.elementDialog.defaultTitle') : node?.name"
    :width="workspaceLayout ? '94%' : 720"
    :height="workspaceLayout ? '92%' : 640"
    :body-padding="false"
    :destroy-on-close="!session"
    @cancel="cancelDialog"
    @close="cancelDialog"
    @confirm="confirmDialog"
  >
    <template #footer>
      <div class="flex w-full items-center gap-2">
        <t-button variant="outline" @click="resetPreview">
          {{ trans('designer.elementDialog.resetButton') }}
        </t-button>
        <div class="flex-1"></div>
        <t-button variant="outline" @click="cancelDialog">
          {{ trans('components.baseDialog.cancelButton') }}
        </t-button>
        <t-button theme="primary" @click="confirmDialog">
          {{ trans('designer.elementDialog.confirmButton') }}
        </t-button>
      </div>
    </template>
    <template #header>
      <icon :name="definition?.icon ?? 'dots'" class="h-4 w-4 text-accent" />
      <span class="max-w-55 truncate text-xs text-ink" :title="node?.name">
        {{
          isBatch
            ? trans('designer.controlPanel.selectionSummary', {
                count: nodes.length,
              })
            : node?.name
        }}
      </span>
      <span class="text-caption text-ink-dim/70">
        {{ definition?.label ?? node?.type }}
      </span>
    </template>

    <!-- 内容区：与侧栏同一套 Schema 驱动字段，修改即时写回文档 -->
    <div v-show="node" class="flex min-h-0 flex-1 flex-col">
      <element-settings-workspace
        v-if="node && workspaceLayout"
        v-model="activeTab"
        :node="node"
        :basic-tab="definition?.settingsDialog?.basicTab"
        :sections="sections"
      >
        <div class="h-full overflow-y-auto">
          <form-block
            v-if="!isBatch"
            :title="trans('designer.elementDialog.nameSection')"
          >
            <designer-form
              :model-value="nameValues"
              :schema="nameSchema"
              @update:model-value="updateName"
            />
          </form-block>
          <form-block :title="trans('designer.elementDialog.transformSection')">
            <inspector-field-panel
              v-for="field in transformFields"
              :key="field.key"
              :field="field"
              :node="node"
              :nodes="nodes"
              @commit="store.history.commit()"
            />
          </form-block>
        </div>
      </element-settings-workspace>
      <dialog-tabs
        v-if="node && !workspaceLayout"
        v-model="activeTab"
        class="min-h-0 flex-1"
      >
        <t-tab-panel
          :value="BASIC_TAB_VALUE"
          :label="trans('designer.elementDialog.basicTab')"
        >
          <template #label>
            <span data-dialog-tab>
              {{ trans('designer.elementDialog.basicTab') }}
            </span>
          </template>
          <div class="h-full overflow-y-auto">
            <form-block
              v-if="!isBatch"
              :title="trans('designer.elementDialog.nameSection')"
            >
              <designer-form
                :model-value="nameValues"
                :schema="nameSchema"
                @update:model-value="updateName"
              />
            </form-block>
            <form-block
              :title="trans('designer.elementDialog.transformSection')"
            >
              <inspector-field-panel
                v-for="field in transformFields"
                :key="field.key"
                :field="field"
                :node="node"
                :nodes="nodes"
                @commit="store.history.commit()"
              />
            </form-block>
          </div>
        </t-tab-panel>
        <t-tab-panel
          v-for="group in tabGroups"
          :key="group.name"
          :value="group.name"
          :label="group.name"
        >
          <template #label>
            <span data-dialog-tab>{{ group.name }}</span>
          </template>
          <div class="h-full overflow-y-auto">
            <form-block
              v-for="section in group.sections"
              :key="section.title"
              :title="section.title"
              :hint="section.hint?.(node)"
            >
              <inspector-field-panel
                v-for="field in section.fields"
                :key="field.key"
                :field="field"
                :node="node"
                :nodes="nodes"
                @commit="store.history.commit()"
              />
            </form-block>
          </div>
        </t-tab-panel>
      </dialog-tabs>
    </div>
  </base-dialog>
</template>
