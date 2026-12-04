<script setup lang="ts">
import { ref } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import VariableTextField from '../variable-text/variable-text-field.vue'
import { canvasControlStyle } from './canvas-control-style'

const bem = useClassPrefix()

const emit = defineEmits<{ leave: [] }>()
defineProps<{ elementId: string; pxPerMm: number }>()
const model = defineModel<string>({ required: true })
const fieldRef = ref<InstanceType<typeof VariableTextField>>()

function focusEnd(point?: Pick<MouseEvent, 'clientX' | 'clientY'>): void {
  fieldRef.value?.focusEnd(point)
}

defineExpose({ focusEnd })
</script>

<template>
  <variable-text-field
    ref="fieldRef"
    v-model="model"
    data-part="variable-text-canvas-editor"
    :actions-style="canvasControlStyle(pxPerMm, 'right')"
    :class="bem('variable-text-canvas-editor')"
    :element-id="elementId"
    inline
    multiline
    @leave="emit('leave')"
  />
</template>

<style scoped>
[data-part='variable-text-canvas-editor'] {
  height: 100%;
  border: 1px dashed var(--color-accent);
  background: transparent;
  overflow: visible !important;
  cursor: text;
}
[data-part='variable-text-canvas-editor']
  :deep([data-component='variable-text__editor']) {
  position: absolute;
  inset: 0;
  align-content: inherit;
  width: 100%;
  min-height: 0;
  height: 100%;
  padding: inherit;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: inherit;
  box-shadow: none;
}
[data-part='variable-text-canvas-editor']
  :deep([data-component='variable-text__actions']) {
  top: 0;
  right: 0;
  bottom: auto;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
</style>
