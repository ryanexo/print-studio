<script setup lang="ts">
import { Input, Textarea } from 'tdesign-vue-next'

defineProps<{
  multiline?: boolean
  placeholder?: string
  rows?: number
}>()

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<string>()
function commitBlur(value: unknown): void {
  emit('blur', value)
  emit('commit')
}
</script>

<template>
  <Textarea
    v-if="multiline"
    v-model="model"
    :autosize="{ minRows: rows ?? 3, maxRows: 8 }"
    :placeholder="placeholder"
    :spellcheck="false"
    @blur="commitBlur"
  />
  <Input v-else v-model="model" :placeholder="placeholder" @blur="commitBlur" />
</template>
