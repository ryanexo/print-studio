<script setup lang="ts">
import { computed } from 'vue'

import SliderField from '../forms/slider-field.vue'

/** 将元素的 0～1 不透明度映射为百分比，批量编辑的混合值以短横线表示。 */
const props = defineProps<{
  disabled?: boolean
  label: string
  mixed?: boolean
}>()
const model = defineModel<number>()
const emit = defineEmits<{ commit: [] }>()
const percent = computed(() => Math.round((model.value ?? 0.5) * 100))
</script>

<template>
  <slider-field
    data-part="settings-workspace__range"
    class="min-h-(--td-comp-size-m) max-w-(--designer-control-width-text)"
    :disabled="disabled"
    :label="label"
    :model-value="percent"
    :value-text="props.mixed ? '—' : `${percent}%`"
    show-value
    @change="model = $event / 100"
    @commit="emit('commit')"
  />
</template>
