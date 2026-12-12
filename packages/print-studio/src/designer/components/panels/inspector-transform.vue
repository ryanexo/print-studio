<script setup lang="ts">
import { computed } from 'vue'

import type { ElementDefinition } from '../../../core/element-registry'
import type { ElementNode } from '../../../core/types'

import InspectorFieldPanel from './inspector-field.vue'
import { isCompactPanelField } from './inspector-panel-layout'
import { transformFieldsFor } from './transform-fields'

/** 侧栏共享变换网格：坐标、尺寸和外观按行配对。 */
const props = defineProps<{
  definition?: ElementDefinition
  node: ElementNode
}>()
const emit = defineEmits<{ commit: [] }>()
const fields = computed(() => transformFieldsFor(props.definition))
</script>

<template>
  <div data-part="inspector-transform" class="grid grid-cols-6 gap-x-2 gap-y-1">
    <div
      v-for="field in fields"
      :key="field.key"
      class="min-w-0"
      :class="{
        'col-span-3 @max-[190px]/inspector:col-span-full':
          isCompactPanelField(field),
        'col-span-full': !isCompactPanelField(field),
        'col-start-1 @min-[267px]/inspector:col-span-2 @max-[267px]/inspector:col-span-full':
          !definition?.transformFields && field.key === 'rotation',
        '@min-[267px]/inspector:col-span-4 @max-[267px]/inspector:col-span-full':
          field.type === 'opacity',
      }"
    >
      <inspector-field-panel
        :field="field"
        :node="node"
        :panel-inline="field.type === 'number' && isCompactPanelField(field)"
        :stacked="field.type !== 'number' && field.type !== 'opacity'"
        compact
        panel
        @commit="emit('commit')"
      />
    </div>
  </div>
</template>
