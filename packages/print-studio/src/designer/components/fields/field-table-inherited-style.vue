<script setup lang="ts">
import { computed } from 'vue'

import type { PaddingMm } from '../../../core/render/padding'
import type { ElementNode } from '../../../core/types'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { isPaddingMm } from '../../../core/render/padding'
import { FONT_FAMILIES } from '../../../core/render/text-layout'
import { asTableProps } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import FieldInheritanceMode from './field-inheritance-mode.vue'
import FieldTablePadding from './field-table-padding.vue'

const bem = useClassPrefix()
const props = defineProps<{
  fallbackKey: 'fontFamily' | 'fontSize' | 'padding'
  max?: number
  min?: number
  node: ElementNode
  presets?: readonly number[]
  step?: number
  unit?: string
}>()
const model = defineModel<PaddingMm | string>()
const emit = defineEmits<{ commit: [] }>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const inherited = computed(
  () => model.value === undefined || model.value === null,
)
const effectiveValue = computed(
  () => model.value ?? asTableProps(props.node.props)[props.fallbackKey],
)
const effectiveNumber = computed(() => {
  return typeof effectiveValue.value === 'number'
    ? effectiveValue.value
    : undefined
})

function setInherited(value: boolean): void {
  model.value = value ? undefined : effectiveValue.value
  emit('commit')
}

function update(value: PaddingMm | string | undefined): void {
  model.value = value
}
</script>

<template>
  <div class="flex flex-col gap-2" :class="bem('table-inherited-style')">
    <field-inheritance-mode
      :inherit-label="trans('elements.tableElement.followTableOption')"
      :model-value="inherited"
      @update:model-value="setInherited"
    />
    <span v-if="inherited" class="text-ink-dim">
      {{
        trans('elements.tableElement.effectiveValue', {
          styleValue: Array.isArray(effectiveValue)
            ? effectiveValue.join(' / ')
            : effectiveValue,
          unit: unit ?? '',
        })
      }}
    </span>
    <t-select
      v-else-if="fallbackKey === 'fontFamily'"
      data-control-width="long"
      :model-value="effectiveValue"
      :options="FONT_FAMILIES"
      :popup-props="popupProps"
      @popup-visible-change="onVisibleChange"
      @update:model-value="update(String($event))"
      @change="emit('commit')"
    />
    <field-table-padding
      v-else-if="fallbackKey === 'padding' && isPaddingMm(effectiveValue)"
      :model-value="effectiveValue"
      @update:model-value="update"
      @commit="emit('commit')"
    />
    <validated-number-field
      v-else
      data-control-width="short"
      :model-value="effectiveNumber"
      :aria-label="
        presets ? trans('elements.tableElement.fontSizeLabel') : undefined
      "
      :presets="presets"
      :min="min"
      :max="max"
      :step="step"
      :suffix="unit"
      theme="normal"
      @update:model-value="update"
      @blur="emit('commit')"
    />
  </div>
</template>
