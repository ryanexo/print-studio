<script setup lang="ts">
import { onMounted, ref } from 'vue'

import VariableTextField from '../variable-text/variable-text-field.vue'

defineProps<{ variableText?: boolean }>()
const emit = defineEmits<{ leave: [] }>()
const model = defineModel<string>({ required: true })
const textareaRef = ref<HTMLTextAreaElement>()
const variableRef = ref<InstanceType<typeof VariableTextField>>()

function select(): void {
  textareaRef.value?.focus()
  textareaRef.value?.select()
  variableRef.value?.select()
}

onMounted(select)
</script>

<template>
  <variable-text-field
    v-if="variableText"
    ref="variableRef"
    v-model="model"
    class="h-full border border-dashed border-accent"
    inline
    multiline
    @leave="emit('leave')"
  />
  <textarea
    v-else
    ref="textareaRef"
    v-model="model"
    class="absolute inset-0 resize-none overflow-hidden border border-dashed border-accent outline-none"
    spellcheck="false"
    @blur="emit('leave')"
  ></textarea>
</template>
