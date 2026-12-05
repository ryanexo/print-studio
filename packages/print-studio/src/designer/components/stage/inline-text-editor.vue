<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { vControlAttributes } from '../forms/control-attributes'
import VariableTextCanvasEditor from './variable-text-canvas-editor.vue'

const props = defineProps<{
  editPoint?: Pick<MouseEvent, 'clientX' | 'clientY'>
  elementId: string
  pxPerMm: number
  variableText?: boolean
}>()
const emit = defineEmits<{ leave: [] }>()
const model = defineModel<string>({ required: true })
const textareaRef = ref<{ $el: HTMLElement }>()
const variableRef = ref<InstanceType<typeof VariableTextCanvasEditor>>()

function focusEnd(): void {
  const textarea = textareaRef.value?.$el.querySelector('textarea')
  if (textarea) {
    textarea.focus({ preventScroll: true })
    const end = textarea.value.length
    textarea.setSelectionRange(end, end)
    textarea.scrollTop = textarea.scrollHeight
    return
  }

  variableRef.value?.focusEnd(props.editPoint)
}

onMounted(focusEnd)
</script>

<template>
  <variable-text-canvas-editor
    v-if="variableText"
    ref="variableRef"
    v-model="model"
    :element-id="elementId"
    :px-per-mm="pxPerMm"
    @leave="emit('leave')"
  />
  <t-textarea
    v-else
    ref="textareaRef"
    v-model="model"
    v-control-attributes="{ spellcheck: 'false' }"
    class="absolute inset-0 h-full w-full"
    spellcheck="false"
    @blur="emit('leave')"
  />
</template>

<style scoped>
:deep(.t-textarea__inner) {
  width: 100%;
  height: 100%;
  resize: none;
  overflow: hidden;
  border: 1px dashed var(--color-accent);
  background: transparent;
  outline: none;
}
</style>
