<script setup lang="ts">
import { computed } from 'vue'

import { parseTemplateSegments } from '@/core/binding-expression'

import { useVariableTextBindings } from './use-variable-text-bindings'

const props = defineProps<{
  relativeTo?: string
  text: string
}>()
const bindings = useVariableTextBindings(() => props.relativeTo)
const segments = computed(() => {
  return parseTemplateSegments(props.text).map((segment) => {
    if (segment.kind === 'text') {
      return { text: segment.text }
    }

    return { variable: bindings.describe(segment.variable) }
  })
})
</script>

<template>
  <div class="variable-text-preview">
    <template v-for="(segment, index) in segments" :key="index">
      <span
        v-if="segment.variable"
        class="variable-text__chip"
        :class="{ 'variable-text__chip--invalid': segment.variable.invalid }"
        :title="segment.variable.title"
      >
        {{ segment.variable.label }}
      </span>
      <template v-else>{{ segment.text }}</template>
    </template>
  </div>
</template>

<style src="./variable-text-chip.css"></style>

<style scoped>
.variable-text-preview {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
