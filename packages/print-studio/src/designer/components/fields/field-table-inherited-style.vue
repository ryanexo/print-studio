<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { FONT_FAMILIES } from '../../../core/render/text-layout'
import { normalizeTableProps } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import FieldInheritanceMode from './field-inheritance-mode.vue'

const bem = useClassPrefix()
const props = defineProps<{
  fallbackKey: 'fontFamily' | 'fontSize' | 'padding'
  kind: 'font' | 'number'
  max?: number
  min?: number
  node: ElementNode
  step?: number
  unit?: string
}>()
const model = defineModel<number | string>()
const emit = defineEmits<{ commit: [] }>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const inherited = computed(
  () => model.value === undefined || model.value === null,
)
const effectiveValue = computed(
  () => model.value ?? normalizeTableProps(props.node.props)[props.fallbackKey],
)

function setInherited(value: boolean): void {
  model.value = value ? undefined : (effectiveValue.value as number | string)
  emit('commit')
}

function update(value: number | string): void {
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
          styleValue: effectiveValue,
          unit: unit ?? '',
        })
      }}
    </span>
    <t-select
      v-else-if="kind === 'font'"
      :model-value="effectiveValue"
      :options="FONT_FAMILIES"
      :popup-props="popupProps"
      @popup-visible-change="onVisibleChange"
      @update:model-value="update(String($event))"
      @change="emit('commit')"
    />
    <t-input-number
      v-else
      :model-value="effectiveValue"
      :min="min"
      :max="max"
      :step="step"
      :suffix="unit"
      @update:model-value="update(Number($event))"
      @blur="emit('commit')"
    />
  </div>
</template>
