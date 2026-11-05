<script setup lang="ts">
import { computed, reactive, watch } from 'vue'

import type { Guide } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const store = useEditorContext().store()

const form = reactive({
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
  return form.orientation === 'horizontal' ? page.height : page.width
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
      form.orientation = guide.orientation
      form.position = guide.position
    } else {
      form.orientation = 'horizontal'
      // 默认放在页面中部（0.5mm 对齐）
      form.position = Math.round((maxExtent.value / 2) * 2) / 2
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
  const extent = form.orientation === 'horizontal' ? page.height : page.width
  const position = Math.min(extent, Math.max(0, Number(form.position) || 0))
  const guide = editingGuide.value
  if (guide) {
    store.guide.move(page.id, guide.id, position)
  } else {
    store.guide.add(page.id, form.orientation, position)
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
    <div class="flex flex-col gap-2.5">
      <label class="flex items-center gap-2 text-[11px]">
        <span class="w-14 text-right text-ink-dim">
          {{ trans('designer.guideDialog.orientationLabel') }}
        </span>
        <select
          v-model="form.orientation"
          class="field-input"
          :disabled="!!editingGuide"
        >
          <option value="horizontal">
            {{ trans('designer.guideDialog.horizontalOption') }}
          </option>
          <option value="vertical">
            {{ trans('designer.guideDialog.verticalOption') }}
          </option>
        </select>
      </label>
      <label class="flex items-center gap-2 text-[11px]">
        <span class="w-14 text-right text-ink-dim">
          {{ trans('designer.guideDialog.positionLabel') }}
        </span>
        <input
          v-model.number="form.position"
          type="number"
          :min="0"
          :max="maxExtent"
          step="0.5"
          class="field-input"
          autofocus
        />
        <span class="text-ink-dim">
          {{ trans('designer.guideDialog.distanceUnit') }}
        </span>
      </label>
      <span class="text-[10px] text-ink-dim/60">
        {{
          trans('designer.guideDialog.positionHint', {
            edge: trans(
              form.orientation === 'horizontal'
                ? 'designer.guideDialog.topEdge'
                : 'designer.guideDialog.leftEdge',
            ),
            maxExtent: maxExtent,
          })
        }}
      </span>
    </div>
  </base-dialog>
</template>

<style scoped>
.field-input {
  width: 100%;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 8px;
  color: var(--color-ink);
  outline: none;
}

.field-input:focus {
  border-color: var(--color-accent);
}
</style>
