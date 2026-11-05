<script setup lang="ts">
import { reactive, watch } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { FALLBACK_CANVAS_COLOR } from '@/designer/ui/canvas-background'
import { trans } from '@/locales/runtime'

import FieldColor from '../fields/field-color.vue'

const store = useEditorContext().store()

const form = reactive({
  color: FALLBACK_CANVAS_COLOR,
})

/** 打开时 seed 当前色：自定义预设用自定义色，固定预设取预设色（token 色回退兜底值），便于在当前色基础上微调 */
watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
    if (name !== 'canvas-color') {
      return
    }
    if (store.view.canvasBackgroundPreset === 'custom') {
      form.color = store.view.customCanvasColor
      return
    }
    const color = store.view.canvasBackground
    form.color = color.startsWith('var(') ? FALLBACK_CANVAS_COLOR : color
  },
  { immediate: true },
)

function apply(): void {
  const color = form.color.trim()
  if (color === '') {
    store.ui.closeDialog()
    return
  }
  store.view.setCanvasBackground('custom', color)
  store.ui.closeDialog()
}
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'canvas-color'"
    :title="trans('designer.canvasColorDialog.dialogTitle')"
    :width="300"
    :confirm-on-enter="true"
    @close="store.ui.closeDialog()"
    @confirm="apply"
  >
    <div class="flex flex-col gap-2.5">
      <label class="flex items-center gap-2 text-[11px]">
        <span class="w-14 shrink-0 text-right text-ink-dim">
          {{ trans('designer.canvasColorDialog.colorLabel') }}
        </span>
        <field-color v-model="form.color" />
      </label>
      <span class="text-[10px] text-ink-dim/60">
        {{ trans('designer.canvasColorDialog.backgroundHint') }}
      </span>
    </div>
  </base-dialog>
</template>
