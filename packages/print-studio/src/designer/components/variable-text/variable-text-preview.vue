<script setup lang="ts">
import { computed, normalizeClass } from 'vue'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { parseTemplateSegments } from '@/core/binding-expression'

import { useVariableTextBindings } from './use-variable-text-bindings'

const bem = useClassPrefix()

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
  <div
    data-test-part="variable-text-preview"
    class="whitespace-pre-wrap wrap-anywhere"
    :class="bem('variable-text-preview')"
  >
    <template v-for="(segment, index) in segments" :key="index">
      <span
        v-if="segment.variable"
        :data-component="
          normalizeClass([
            [
              'variable-text__chip',
              { ['variable-text__chip--invalid']: segment.variable.invalid },
            ],
          ])
        "
        :class="[
          bem('variable-text__chip'),
          { [bem('variable-text__chip--invalid')]: segment.variable.invalid },
        ]"
        :title="segment.variable.title"
      >
        {{ segment.variable.label }}
      </span>
      <template v-else>{{ segment.text }}</template>
    </template>
  </div>
</template>

<style src="./variable-text-chip.css"></style>
