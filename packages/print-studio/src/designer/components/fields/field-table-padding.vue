<script setup lang="ts">
import { computed, useId } from 'vue'

import type { PaddingMm } from '../../../core/render/padding'

import { paddingSides } from '../../../core/render/padding'
import { trans } from '../../../locales/runtime'
import ValidatedNumberField from '../forms/validated-number-field.vue'

/** 表格及其各级样式共用的毫米内边距编辑器，按分组整体提交。 */
const model = defineModel<PaddingMm>()
const emit = defineEmits<{ commit: [] }>()
const groupName = useId()
const values = computed(() =>
  Array.isArray(model.value) ? model.value : [model.value],
)
const labels = computed(() => {
  switch (values.value.length) {
    case 2:
      return [
        trans('elements.tableElement.paddingVertical'),
        trans('elements.tableElement.paddingHorizontal'),
      ]
    case 4:
      return [
        trans('elements.tableElement.paddingTop'),
        trans('elements.tableElement.paddingRight'),
        trans('elements.tableElement.paddingBottom'),
        trans('elements.tableElement.paddingLeft'),
      ]
    default:
      return [trans('elements.tableElement.cellPaddingLabel')]
  }
})

/** 展开时沿用各边当前值，合并时以上边和右边作为同组的值。 */
function setMode(count: unknown): void {
  const { bottom, left, right, top } = paddingSides(model.value ?? 0)
  if (count === 4) {
    model.value = [top, right, bottom, left]
  } else if (count === 2) {
    model.value = [top, right]
  } else {
    model.value = top
  }
  emit('commit')
}

function update(index: number, value: number | undefined): void {
  if (value === undefined) {
    return
  }
  if (Array.isArray(model.value)) {
    const next: PaddingMm = [...model.value]
    next[index] = value
    model.value = next
  } else {
    model.value = value
  }
}
</script>

<template>
  <div
    data-component="table-padding"
    class="flex w-full min-w-0 flex-col gap-2"
  >
    <t-radio-group
      class="max-w-full self-start"
      :name="groupName"
      :aria-label="trans('elements.tableElement.cellPaddingLabel')"
      :model-value="values.length"
      variant="primary-filled"
      @update:model-value="setMode"
    >
      <t-radio-button :value="1">
        {{ trans('elements.tableElement.paddingUniform') }}
      </t-radio-button>
      <t-radio-button :value="2">
        {{ trans('elements.tableElement.paddingAxes') }}
      </t-radio-button>
      <t-radio-button :value="4">
        {{ trans('elements.tableElement.paddingSides') }}
      </t-radio-button>
    </t-radio-group>
    <div class="flex flex-wrap gap-2">
      <div
        v-for="(label, index) in labels"
        :key="label"
        class="flex min-w-0 basis-(--designer-control-width-short) flex-col gap-1"
      >
        <span v-if="values.length > 1" class="text-ink-dim">{{ label }}</span>
        <validated-number-field
          data-control-width="short"
          :aria-label="label"
          :model-value="values[index]"
          :min="0"
          :max="10"
          :step="0.5"
          :suffix="trans('elements.tableElement.distanceUnit')"
          theme="normal"
          @update:model-value="update(index, $event)"
          @blur="emit('commit')"
        />
      </div>
    </div>
  </div>
</template>
