<script setup lang="ts">
/**
 * 对齐基准选择：选区 / 页面 / 关键对象（同 Illustrator「对齐到」）。
 * 关键对象在画布或图层面板中指定；这里可切换基准、查看与清除关键对象。
 */
import { computed } from 'vue'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import IconButton from './icon-button.vue'

const ctx = useEditorContext()
const store = ctx.store()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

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

/** 关键对象名称；未设置时提示在画布上单击 */
const keyName = computed(() => {
  const id = store.selection.keyId
  const node = id ? store.element.get(id) : null
  return (
    store.selection.groups.find((group) => group.id === id)?.name ??
    node?.name ??
    trans('designer.alignGrid.keyObjectEmptyLabel')
  )
})

const canSelectKey = computed(() => store.selection.units.length > 1)
const showKeyHint = computed(() => {
  return (
    store.selection.keyId !== null ||
    (canSelectKey.value && store.view.alignPanel.target === 'key')
  )
})

function changeTarget(value: unknown): void {
  if (value === 'selection' || value === 'page' || value === 'key') {
    // 选择「关键对象」但尚未设置时，以主对象（选区首个元素）作为初始关键对象
    if (value === 'key' && !store.selection.keyId && canSelectKey.value) {
      void ctx.commands.dispatch('element.setKeyObject')
    }

    store.view.updateAlignPanel({ target: value })
  }
}
</script>

<template>
  <div class="flex min-w-0 max-w-full flex-col gap-1">
    <t-select
      class="!w-full min-w-0"
      size="small"
      :model-value="store.view.alignPanel.target"
      :options="targetOptions"
      :popup-props="popupProps"
      :aria-label="trans('designer.alignGrid.targetLabel')"
      :title="trans('designer.alignGrid.targetLabel')"
      @change="changeTarget"
      @popup-visible-change="onVisibleChange"
    />
    <div
      v-if="store.view.alignPanel.target === 'key'"
      class="flex min-w-0 items-center gap-1"
    >
      <span
        class="min-w-0 flex-1 truncate rounded-sm border border-edge bg-panel px-2 py-1 text-xs"
        :class="store.selection.keyId ? 'text-ink' : 'text-ink-dim'"
        :title="trans('designer.alignGrid.keyObjectLabel')"
      >
        {{ keyName }}
      </span>
      <icon-button
        v-if="store.selection.keyId"
        icon="clear"
        :label="trans('designer.alignGrid.clearKeyObjectLabel')"
        @click="ctx.commands.dispatch('element.clearKeyObject')"
      />
    </div>
    <p v-if="showKeyHint" class="text-compact leading-4 text-ink-dim">
      {{ trans('designer.alignGrid.keyObjectHint') }}
    </p>
  </div>
</template>
