<script setup lang="ts">
import type { ElementNode, InspectorField } from '../../../core/types'

import InspectorFieldPanel from './inspector-field.vue'

/** 短图标选项字段按各自的按钮组宽度排列，整组换行。 */
defineProps<{
  fields: InspectorField[]
  node: ElementNode
  nodes?: ElementNode[]
  panel?: boolean
}>()
const emit = defineEmits<{ commit: [] }>()
</script>

<template>
  <div
    class="flex flex-wrap items-start gap-x-2 gap-y-1.5"
    data-part="inspector-choice-row"
  >
    <div
      v-for="field in fields"
      :key="field.key"
      :style="{ '--inspector-choice-count': field.options?.length }"
    >
      <inspector-field-panel
        :field="field"
        :node="node"
        :nodes="nodes"
        :compact="panel"
        :panel="panel"
        stacked
        @commit="emit('commit')"
      />
    </div>
  </div>
</template>

<style scoped>
[data-part='inspector-choice-row'] > div {
  width: calc(
    var(--td-comp-size-m) * var(--inspector-choice-count) + var(--spacing) *
      0.5 * (var(--inspector-choice-count) - 1)
  );
  max-width: 100%;
}
</style>
