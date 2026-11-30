<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '../../../components/s-form'

import { BaseDialog } from '../../../components/base-dialog'
import { trans } from '../../../locales/runtime'
import { FALLBACK_CANVAS_COLOR } from '../../config/canvas-background'
import { useEditorContext } from '../../context/editor-context'
import DesignerForm from '../forms/designer-form.vue'

const ctx = useEditorContext()
const store = ctx.store()

const form = ref<SFormValues>({
  color: FALLBACK_CANVAS_COLOR,
})

/** 打开时 seed 当前色：自定义预设用自定义色，固定预设取预设色（token 色回退兜底值），便于在当前色基础上微调 */
const schema = computed<SFormSchema>(() => {
  return [
    {
      field: 'color',
      help: trans('designer.canvasColorDialog.backgroundHint'),
      label: trans('designer.canvasColorDialog.colorLabel'),
      props: { resetValue: FALLBACK_CANVAS_COLOR },
      type: 'colorField',
    },
  ]
})

function apply(): void {
  const color = String(form.value.color ?? '').trim()
  if (color === '') {
    store.ui.closeDialog()
    return
  }
  ctx.commands.invoke('canvas.setBackground', 'custom', color)
  store.ui.closeDialog()
}

watch(
  () => {
    return store.ui.activeDialog.name
  },
  (name) => {
    if (name !== 'canvas-color') {
      return
    }
    if (store.view.canvasBackgroundPreset === 'custom') {
      form.value.color = store.view.customCanvasColor
      return
    }
    const color = store.view.canvasBackground
    form.value.color = color.startsWith('var(') ? FALLBACK_CANVAS_COLOR : color
  },
  { immediate: true },
)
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
    <designer-form v-model="form" :schema="schema" />
  </base-dialog>
</template>
