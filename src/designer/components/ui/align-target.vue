<script setup lang="ts">
/**
 * 对齐基准选择：选区 / 页面 / 关键对象（同 Illustrator「对齐到」）。
 * 选择关键对象时，从当前选区中指定一个作为不动的参照。
 */
import { computed, watch } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const store = useEditorContext().store()

const targetOptions = computed(() => {
  return [
    {
      label: trans('designer.alignGrid.targetSelectionLabel'),
      value: 'selection',
    },
    { label: trans('designer.alignGrid.targetPageLabel'), value: 'page' },
    { label: trans('designer.alignGrid.targetKeyLabel'), value: 'key' },
  ]
})

const keyOptions = computed(() => {
  return store.selection.unlockedNodes.map((node) => {
    return { label: node.name || node.id, value: node.id }
  })
})

function changeTarget(value: unknown): void {
  if (value === 'selection' || value === 'page' || value === 'key') {
    store.view.updateAlignPanel({ target: value })
  }
}

function changeKey(value: unknown): void {
  if (typeof value === 'string') {
    store.view.updateAlignPanel({ keyId: value })
  }
}

/** 关键对象必须落在当前选区内，否则回落到选区首个元素 */
watch(
  [() => store.view.alignPanel.target, keyOptions],
  () => {
    if (store.view.alignPanel.target !== 'key') {
      return
    }
    const options = keyOptions.value
    const isValid = options.some(
      (option) => option.value === store.view.alignPanel.keyId,
    )
    if (!isValid) {
      store.view.updateAlignPanel({ keyId: options[0]?.value ?? '' })
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex shrink-0 flex-nowrap items-center gap-1">
    <t-select
      class="w-[104px] shrink-0"
      size="small"
      :model-value="store.view.alignPanel.target"
      :options="targetOptions"
      :aria-label="trans('designer.alignGrid.targetLabel')"
      :title="trans('designer.alignGrid.targetLabel')"
      @change="changeTarget"
    />
    <t-select
      v-if="store.view.alignPanel.target === 'key'"
      class="w-[120px] shrink-0"
      size="small"
      :model-value="store.view.alignPanel.keyId"
      :options="keyOptions"
      :aria-label="trans('designer.alignGrid.keyObjectLabel')"
      :title="trans('designer.alignGrid.keyObjectLabel')"
      @change="changeKey"
    />
  </div>
</template>
