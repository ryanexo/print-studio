<script setup lang="ts">
import { computed, h } from 'vue'

import type { ActionProps } from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'

import { ButtonGroup } from '@/components/button-group'
import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { useEditorContext } from '@/designer/context/editor-context'
import { findToolById } from '@/designer/tools'
import { trans } from '@/locales/runtime'

import DesignerForm from '../forms/designer-form.vue'
import AlignGrid from '../ui/align-grid.vue'
import AlignTarget from '../ui/align-target.vue'
import FormBlock from '../ui/form-block.vue'
import IconButton from '../ui/icon-button.vue'
import Icon from '../ui/icon.vue'
import CheckToggle from './check-toggle.vue'

const toolFormProps = { labelWidth: 36 }
const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const { popupProps } = usePopupLayer()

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
        max: 50,
        min: 1,
        suffix: trans('designer.optionsBar.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
  ]
})

const activeTool = computed(() => {
  const command = commands.get(`tool.use.${store.view.activeTool}`)
  return command ? findToolById(store.view.activeTool, ctx.elements) : undefined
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
  <!-- 选项栏：左侧控件区宽度不足时裁剪（clip），右侧撤销/重做始终可见 -->
  <div
    class="flex h-10 shrink-0 flex-nowrap items-center border-b border-edge bg-panel pl-3 pr-2"
  >
    <div
      class="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap"
    >
      <template v-if="activeTool?.kind === 'select'">
        <span class="shrink-0 text-[11px] text-ink-dim">
          {{ trans('designer.optionsBar.alignLabel') }}
        </span>
        <align-grid />
        <t-popup v-bind="popupProps" trigger="click" placement="bottom-left">
          <icon-button
            icon="dots"
            :label="trans('designer.optionsBar.moreAlignLabel')"
          />
          <template #content>
            <div class="w-60 max-w-[calc(100vw-32px)] whitespace-normal">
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
        <div class="h-5 w-px shrink-0 bg-edge"></div>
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
        <div class="h-5 w-px shrink-0 bg-edge"></div>
        <check-toggle
          v-model="previewWithData"
          :label="trans('designer.optionsBar.dataPreviewLabel')"
        />
        <span class="text-[10px] text-ink-dim/60">
          {{ trans('designer.optionsBar.dataPreviewHint') }}
        </span>
        <div class="h-5 w-px shrink-0 bg-edge"></div>
        <designer-form
          v-model="gridValues"
          class="!w-36 shrink-0"
          :schema="gridSchema"
          :form-props="toolFormProps"
        />
      </template>

      <template v-else-if="activeTool?.kind === 'hand'">
        <span class="text-[11px] text-ink-dim">
          {{ trans('designer.optionsBar.panHint') }}
        </span>
      </template>

      <template v-else-if="activeTool?.kind === 'element'">
        <icon :name="activeTool.icon" class="h-4 w-4 shrink-0 text-accent" />
        <check-toggle
          v-model="clickToCreate"
          :label="trans('designer.optionsBar.continuousPlacementLabel')"
        />
        <span class="text-[11px] text-ink-dim">
          {{
            trans(
              clickToCreate
                ? 'designer.optionsBar.continuousPlacementHint'
                : 'designer.optionsBar.drawingHint',
              { toolName: activeTool?.label ?? '' },
            )
          }}
        </span>
      </template>
    </div>

    <button-group
      class="ml-2 shrink-0"
      :actions="historyActions"
      :wrap="false"
    />
  </div>
</template>
