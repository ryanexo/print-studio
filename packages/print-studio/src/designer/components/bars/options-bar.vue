<script setup lang="ts">
import { computed, h } from 'vue'

import type { ActionProps } from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'

import { ButtonGroup } from '../../../components/button-group'
import OverflowRow from '../../../components/overflow-row/overflow-row.vue'
import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { createElement } from '../../../core/document-model'
import { getContextInspectorSections } from '../../../core/inspector'
import { resolvePageExtensionNode } from '../../../core/page-extensions'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useElementDefinition } from '../../context/use-element-definition'
import { getStageService } from '../../services/stage-service'
import { findToolById } from '../../tools'
import DesignerForm from '../forms/designer-form.vue'
import AlignGrid from '../ui/align-grid.vue'
import AlignTarget from '../ui/align-target.vue'
import FormBlock from '../ui/form-block.vue'
import IconButton from '../ui/icon-button.vue'
import Icon from '../ui/icon.vue'
import CheckToggle from './check-toggle.vue'
import ToolOptionField from './tool-option-field.vue'

const bem = useClassPrefix()
const toolFormProps = { labelWidth: 36 }
const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const { popupProps: alignPopupProps } = usePopupLayer()
const { popupProps: assistPopupProps } = usePopupLayer()

const snapToGrid = settingModel('snapToGrid')
const snapToGuides = settingModel('snapToGuides')
const snapToMargins = settingModel('snapToMargins')
const snapToElements = settingModel('snapToElements')
const guidesLocked = settingModel('guidesLocked')
const previewWithData = settingModel('previewWithData')
const clickToCreate = settingModel('clickToCreate')
const gridValues = computed<SFormValues>({
  get() {
    return { gridSize: store.view.settings.gridSize }
  },
  set(values) {
    store.view.updateSettings({ gridSize: Number(values.gridSize) || 1 })
  },
})
const gridSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'gridSize',
      label: trans('designer.optionsBar.gridLabel'),
      props: {
        compact: true,
        max: 50,
        min: 1,
        suffix: trans('designer.optionsBar.distanceUnit'),
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
  ]
})

const activeTool = computed(() => {
  const command = commands.get(`tool.use.${store.view.activeTool}`)
  return command ? findToolById(store.view.activeTool, ctx.elements) : undefined
})

const optionType = computed(() => {
  if (activeTool.value?.kind === 'element') {
    return activeTool.value.elementType
  }
  if (activeTool.value?.kind === 'select' && store.selection.sameType) {
    return store.selection.primary?.type
  }
  return undefined
})
const optionDefinition = useElementDefinition(() => optionType.value)
const optionNodes = computed(() => {
  if (
    !optionType.value ||
    !store.selection.sameType ||
    store.selection.primary?.type !== optionType.value
  ) {
    return []
  }
  return store.selection.nodes.map((node) => {
    return resolvePageExtensionNode(store.document.data, node, ctx.elements)
  })
})
const optionNode = computed(() => {
  if (optionNodes.value.length) {
    return optionNodes.value[0]
  }
  const definition = optionDefinition.value
  return definition
    ? createElement(
        definition.type,
        {
          props: store.element.getToolProps(definition.type),
        },
        ctx.elements,
      )
    : undefined
})
const optionFields = computed(() => {
  const definition = optionDefinition.value
  const node = optionNode.value
  if (!definition || !node) {
    return []
  }
  const sections = optionNodes.value.length
    ? getContextInspectorSections(
        definition.inspectorSections,
        store.document.data,
        node,
        ctx.elements,
      )
    : definition.inspectorSections
  const fields = sections.flatMap((section) => section.fields)
  const keys =
    definition.toolOptions ??
    fields
      .filter((field) =>
        ['boolean', 'color', 'number', 'select'].includes(field.type),
      )
      .slice(0, 3)
      .map((field) => field.key)
  return keys.flatMap((key) => {
    const field = fields.find((field) => field.key === key)
    if (
      !field ||
      (optionNodes.value.length > 1 && !field.batchEditable) ||
      ![node, ...optionNodes.value].every(
        (target) => field.showIf?.(target.props) ?? true,
      )
    ) {
      return []
    }
    return [field]
  })
})
const optionContextLabel = computed(() => {
  if (optionDefinition.value) {
    return trans(
      optionNodes.value.length
        ? 'designer.optionsBar.selectionContext'
        : 'designer.optionsBar.creationContext',
      { count: optionNodes.value.length, name: optionDefinition.value.label },
    )
  }
  if (activeTool.value?.kind === 'select' && !store.selection.isEmpty) {
    return trans('designer.controlPanel.selectionSummary', {
      count: store.selection.nodes.length,
    })
  }
  return activeTool.value?.label ?? ''
})
const optionContextKey = computed(() => {
  return optionNodes.value.length
    ? optionNodes.value.map((node) => node.id).join(',')
    : store.view.activeTool
})
const zoomValues = computed<SFormValues>({
  get() {
    return { zoom: Math.round(store.view.zoom * 100) }
  },
  set(values) {
    if (typeof values.zoom === 'number') {
      const value = values.zoom / 100
      const stage = getStageService(store).getStageController()
      if (stage?.zoomTo) {
        stage.zoomTo(value)
      } else {
        store.view.setZoom(value)
      }
    }
  },
})
const zoomSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'zoom',
      label: trans('designer.optionsBar.zoomLabel'),
      props: { compact: true, max: 800, min: 5, suffix: '%', theme: 'normal' },
      type: 'validatedNumber',
    },
  ]
})

const historyActions = computed<ActionProps[]>(() => {
  return [
    {
      'aria-label': trans('designer.optionsBar.undoTitle'),
      disabled: !store.history.canUndo,
      id: 'undo',
      onClick: function () {
        execute('edit.undo')
      },
      shape: 'square',
      slots: { icon: () => [h(Icon, { class: 'h-4 w-4', name: 'undo' })] },
      title: trans('designer.optionsBar.undoTitle'),
      variant: 'outline',
    },
    {
      'aria-label': trans('designer.optionsBar.redoTitle'),
      disabled: !store.history.canRedo,
      id: 'redo',
      onClick: function () {
        execute('edit.redo')
      },
      shape: 'square',
      slots: { icon: () => [h(Icon, { class: 'h-4 w-4', name: 'redo' })] },
      title: trans('designer.optionsBar.redoTitle'),
      variant: 'outline',
    },
  ]
})

function execute(id: string): void {
  void commands.dispatch(id)
}

function settingModel<Key extends keyof typeof store.view.settings>(key: Key) {
  return computed({
    get: function () {
      return store.view.settings[key]
    },
    set: function (value: (typeof store.view.settings)[Key]) {
      store.view.updateSettings({ [key]: value })
    },
  })
}
</script>

<template>
  <div
    data-test-part="options-bar"
    class="flex h-10 min-w-0 shrink-0 items-center gap-2 border-b border-edge bg-panel pl-3 pr-2"
    :class="bem('options-bar')"
  >
    <span
      data-test-part="options-bar__context"
      class="max-w-44 shrink truncate text-compact text-ink-dim min-w-0"
      :class="bem('options-bar__context')"
      :title="optionContextLabel"
    >
      {{ optionContextLabel }}
    </span>
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <overflow-row
        v-if="optionNode && optionFields.length"
        :key="optionContextKey"
        class="flex-1"
        :items="optionFields"
        :more-label="trans('designer.optionsBar.morePropertiesLabel')"
      >
        <template #default="{ item: field }">
          <tool-option-field
            :defaults="optionNodes.length === 0"
            :field="field"
            :node="optionNode"
            :nodes="optionNodes"
          />
        </template>
      </overflow-row>
      <template v-else-if="activeTool?.kind === 'hand'">
        <designer-form
          v-model="zoomValues"
          class="!w-48 shrink-0"
          :schema="zoomSchema"
          :form-props="toolFormProps"
        />
      </template>
    </div>
    <div
      class="flex shrink-0 items-center gap-2"
      :class="bem('options-bar__actions')"
    >
      <template
        v-if="activeTool?.kind === 'select' && !store.selection.isEmpty"
      >
        <t-popup
          v-bind="alignPopupProps"
          trigger="click"
          placement="bottom-left"
        >
          <icon-button
            icon="align-left"
            :label="trans('designer.optionsBar.moreAlignLabel')"
          />
          <template #content>
            <div class="w-60 max-w-[calc(100vw-32px)] whitespace-normal">
              <form-block
                :title="trans('designer.controlPanel.alignObjectsSection')"
              >
                <align-grid />
              </form-block>
              <form-block
                :title="trans('designer.controlPanel.distributeObjectsSection')"
              >
                <align-grid kind="distribute" />
              </form-block>
              <form-block
                :title="trans('designer.controlPanel.distributeSpacingSection')"
              >
                <align-grid kind="spacing" />
              </form-block>
              <form-block
                :title="trans('designer.controlPanel.alignToSection')"
              >
                <align-target />
              </form-block>
            </div>
          </template>
        </t-popup>
      </template>
      <t-popup
        v-bind="assistPopupProps"
        trigger="click"
        placement="bottom-right"
      >
        <icon-button
          icon="sliders"
          :label="trans('designer.optionsBar.assistLabel')"
        />
        <template #content>
          <div class="flex w-60 max-w-[calc(100vw-32px)] flex-col gap-3 p-2">
            <check-toggle
              v-model="snapToGrid"
              :label="trans('designer.optionsBar.snapToGridLabel')"
            />
            <check-toggle
              v-model="snapToGuides"
              :label="trans('designer.optionsBar.snapToGuidesLabel')"
            />
            <check-toggle
              v-model="snapToElements"
              :label="trans('designer.optionsBar.snapToElementsLabel')"
            />
            <check-toggle
              v-model="snapToMargins"
              :label="trans('designer.optionsBar.snapToMarginsLabel')"
            />
            <check-toggle
              v-model="guidesLocked"
              :label="trans('designer.optionsBar.lockGuidesLabel')"
            />
            <designer-form
              v-model="gridValues"
              class="shrink-0"
              :schema="gridSchema"
              :form-props="toolFormProps"
            />
          </div>
        </template>
      </t-popup>
      <check-toggle
        v-model="previewWithData"
        :label="trans('designer.optionsBar.dataPreviewLabel')"
        :title="trans('designer.optionsBar.dataPreviewHint')"
      />
      <template v-if="activeTool?.kind === 'element'">
        <check-toggle
          v-model="clickToCreate"
          :label="trans('designer.optionsBar.continuousPlacementLabel')"
        />
      </template>
    </div>

    <button-group
      class="ml-2 shrink-0"
      :actions="historyActions"
      :wrap="false"
    />
  </div>
</template>
