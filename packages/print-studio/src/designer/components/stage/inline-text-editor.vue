<script setup lang="ts">
import { onMounted, ref } from 'vue'

import VariableTextCanvasEditor from './variable-text-canvas-editor.vue'

const props = defineProps<{
  editPoint?: Pick<MouseEvent, 'clientX' | 'clientY'>
  elementId: string
  pxPerMm: number
  variableText?: boolean
}>()
const emit = defineEmits<{ leave: [] }>()
const model = defineModel<string>({ required: true })
const textareaRef = ref<HTMLTextAreaElement>()
const variableRef = ref<InstanceType<typeof VariableTextCanvasEditor>>()

function focusEnd(): void {
  const textarea = textareaRef.value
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
  <textarea
    v-else
    ref="textareaRef"
    v-model="model"
    class="absolute inset-0 h-full w-full resize-none overflow-hidden border border-dashed border-accent bg-transparent outline-none"
    spellcheck="false"
    @blur="emit('leave')"
  ></textarea>
</template>
