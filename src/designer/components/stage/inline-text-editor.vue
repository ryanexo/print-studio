<script setup lang="ts">
import { onMounted, ref } from 'vue'

import VariableTextCanvasEditor from '../variable-text/variable-text-canvas-editor.vue'

defineProps<{ variableText?: boolean }>()
const emit = defineEmits<{ leave: [] }>()
const model = defineModel<string>({ required: true })
const textareaRef = ref<HTMLTextAreaElement>()
const variableRef = ref<InstanceType<typeof VariableTextCanvasEditor>>()

function select(): void {
  textareaRef.value?.focus()
  textareaRef.value?.select()
  variableRef.value?.select()
}

onMounted(select)
</script>

<template>
  <variable-text-canvas-editor
    v-if="variableText"
    ref="variableRef"
    v-model="model"
    @leave="emit('leave')"
  />
  <textarea
    v-else
    ref="textareaRef"
    v-model="model"
    class="absolute inset-0 resize-none overflow-hidden border border-dashed border-accent bg-transparent outline-none"
    spellcheck="false"
    @blur="emit('leave')"
  ></textarea>
</template>
