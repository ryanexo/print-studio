<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { Guide } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import DesignerForm from '../forms/designer-form.vue'

const store = useEditorContext().store()

const form = ref<SFormValues>({
  orientation: 'horizontal' as Guide['orientation'],
  position: 0,
})

const editingGuide = computed(function () {
  const { guideId, pageId } = store.ui.activeDialog
  if (!guideId || !pageId) {
    return null
  }
  return store.guide.get(pageId, guideId) ?? null
})

/** 目标页面（编辑模式取参考线所在页，新建模式取对话框指定的活动页） */
const targetPage = computed(function () {
  return store.page.get(store.ui.activeDialog.pageId ?? '') ?? store.page.active
})

const maxExtent = computed(function () {
  const page = targetPage.value
  if (!page) {
    return 0
  }
  return form.value.orientation === 'horizontal' ? page.height : page.width
})

const schema = computed<SFormSchema>(function () {
  return [
    {
      field: 'orientation',
      label: trans('designer.guideDialog.orientationLabel'),
      props: {
        disabled: Boolean(editingGuide.value),
        options: [
          {
            label: trans('designer.guideDialog.horizontalOption'),
            value: 'horizontal',
          },
          {
            label: trans('designer.guideDialog.verticalOption'),
            value: 'vertical',
          },
        ],
      },
      type: 'select',
    },
    {
      field: 'position',
      help: trans('designer.guideDialog.positionHint', {
        edge: trans(
          form.value.orientation === 'horizontal'
            ? 'designer.guideDialog.topEdge'
            : 'designer.guideDialog.leftEdge',
        ),
        maxExtent: maxExtent.value,
      }),
      label: trans('designer.guideDialog.positionLabel'),
      props: {
        max: maxExtent.value,
        min: 0,
        step: 0.5,
        suffix: trans('designer.guideDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
  ]
})

watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
    if (name !== 'guide') {
      return
    }
    const guide = editingGuide.value
    if (guide) {
      form.value.orientation = guide.orientation
      form.value.position = guide.position
    } else {
      form.value.orientation = 'horizontal'
      // 默认放在页面中部（0.5mm 对齐）
      form.value.position = Math.round((maxExtent.value / 2) * 2) / 2
    }
  },
  { immediate: true },
)

function apply(): void {
  const page = targetPage.value
  if (!page) {
    store.ui.closeDialog()
    return
  }
  const extent =
    form.value.orientation === 'horizontal' ? page.height : page.width
  const position = Math.min(
    extent,
    Math.max(0, Number(form.value.position) || 0),
  )
  const guide = editingGuide.value
  if (guide) {
    store.guide.move(page.id, guide.id, position)
  } else {
    store.guide.add(
      page.id,
      form.value.orientation as Guide['orientation'],
      position,
    )
  }
  store.ui.closeDialog()
}
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'guide'"
    :title="
      editingGuide
        ? trans('designer.guideDialog.editTitle')
        : trans('designer.guideDialog.createTitle')
    "
    :width="300"
    :confirm-on-enter="true"
    :confirm-btn="
      editingGuide
        ? trans('designer.guideDialog.applyButton')
        : trans('designer.guideDialog.addButton')
    "
    @close="store.ui.closeDialog()"
    @confirm="apply"
  >
    <designer-form v-model="form" :schema="schema" />
  </base-dialog>
</template>
