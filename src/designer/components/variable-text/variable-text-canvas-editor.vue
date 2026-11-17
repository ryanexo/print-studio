<script setup lang="ts">
import { ref } from 'vue'

import VariableTextField from './variable-text-field.vue'

const emit = defineEmits<{ leave: [] }>()
const model = defineModel<string>({ required: true })
const fieldRef = ref<InstanceType<typeof VariableTextField>>()

function select(): void {
  fieldRef.value?.select()
}

defineExpose({ select })
</script>

<template>
  <variable-text-field
    ref="fieldRef"
    v-model="model"
    class="variable-text-canvas-editor"
    inline
    multiline
    @leave="emit('leave')"
  />
</template>

<style scoped>
.variable-text-canvas-editor {
  height: 100%;
  border: 1px dashed var(--color-accent);
  background: transparent;
  overflow: visible !important;
}
.variable-text-canvas-editor :deep(.variable-text__editor) {
  flex: 0 1 auto;
  width: 100%;
  min-height: 1lh;
  max-height: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: inherit;
  box-shadow: none;
}
.variable-text-canvas-editor :deep(.variable-text__actions) {
  top: 0;
  right: 0;
  bottom: auto;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
  transform: translateY(-100%);
}
</style>
