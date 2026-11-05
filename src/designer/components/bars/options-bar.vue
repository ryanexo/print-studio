<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { findToolById } from '@/designer/tools'
import { trans } from '@/locales/runtime'

import AlignGrid from '../../ui/align-grid.vue'
import IconButton from '../../ui/icon-button.vue'
import Icon from '../../ui/icon.vue'
import CheckToggle from './check-toggle.vue'

const store = useEditorContext().store()
const { commands } = useEditorContext()

function execute(id: string): void {
  void commands.execute(id)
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

const snapToGrid = settingModel('snapToGrid')
const snapToGuides = settingModel('snapToGuides')
const snapToElements = settingModel('snapToElements')
const guidesLocked = settingModel('guidesLocked')
const previewWithData = settingModel('previewWithData')
const gridSize = settingModel('gridSize')

const activeTool = computed(function () {
  return findToolById(store.view.activeTool)
})
</script>

<template>
  <!-- 选项栏：左侧控件区宽度不足时裁剪（clip），右侧撤销/重做始终可见 -->
  <div
    class="flex h-10 shrink-0 flex-nowrap items-center border-b border-edge bg-panel pl-3 pr-2"
  >
    <div
      class="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-hidden whitespace-nowrap"
    >
      <template v-if="activeTool?.kind === 'select'">
        <span class="shrink-0 text-[11px] text-ink-dim">
          {{ trans('designer.optionsBar.alignLabel') }}
        </span>
        <align-grid class="!px-0 !pb-0" />
        <div class="h-5 w-px shrink-0 bg-edge"></div>
        <icon-button
          icon="dist-h"
          :label="trans('designer.optionsBar.distributeHorizontallyLabel')"
          @click="execute('element.distribute.h')"
        />
        <icon-button
          icon="dist-v"
          :label="trans('designer.optionsBar.distributeVerticallyLabel')"
          @click="execute('element.distribute.v')"
        />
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
        <label
          class="flex shrink-0 items-center gap-1 text-[11px] text-ink-dim"
        >
          {{ trans('designer.optionsBar.gridLabel') }}
          <input
            v-model.number="gridSize"
            type="number"
            :min="1"
            :max="50"
            class="w-12 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-ink outline-none focus:border-accent"
          />
          {{ trans('designer.optionsBar.distanceUnit') }}
        </label>
      </template>

      <template v-else-if="activeTool?.kind === 'hand'">
        <span class="text-[11px] text-ink-dim">
          {{ trans('designer.optionsBar.panHint') }}
        </span>
      </template>

      <template v-else-if="activeTool?.kind === 'element'">
        <icon :name="activeTool.icon" class="h-4 w-4 shrink-0 text-accent" />
        <span class="text-[11px] text-ink-dim">
          {{
            trans('designer.optionsBar.drawingHint', {
              toolName: activeTool?.label ?? '',
            })
          }}
        </span>
      </template>
    </div>

    <button
      class="option-btn ml-2 shrink-0"
      :class="{ 'opacity-40': !store.history.canUndo }"
      :title="trans('designer.optionsBar.undoTitle')"
      :disabled="!store.history.canUndo"
      @click="execute('edit.undo')"
    >
      <icon name="undo" class="h-4 w-4" />
    </button>
    <button
      class="option-btn shrink-0"
      :class="{ 'opacity-40': !store.history.canRedo }"
      :title="trans('designer.optionsBar.redoTitle')"
      :disabled="!store.history.canRedo"
      @click="execute('edit.redo')"
    >
      <icon name="redo" class="h-4 w-4" />
    </button>
  </div>
</template>

<style scoped>
.option-btn {
  display: flex;
  height: 26px;
  width: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  color: var(--color-ink-dim);
}

.option-btn:hover:not(:disabled) {
  background: var(--color-panel-3);
  color: var(--color-ink);
}
</style>
