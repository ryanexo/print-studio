<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TextProps } from '../../../elements/shared/text-style'

import {
  buildTextStyle,
  resolveTextContentOffset,
} from '../../../elements/shared/text-style'
import { useEditorContext } from '../../context/editor-context'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()
const store = useEditorContext().store()

const text = computed(() => {
  return String(props.node.props.text ?? '')
})

const styleObject = computed(() => {
  return buildTextStyle(props.node.props as unknown as TextProps, props.pxPerMm)
})
const contentOffset = computed(() =>
  resolveTextContentOffset(styleObject.value),
)
</script>

<template>
  <div :style="styleObject">
    <variable-text-preview
      v-if="!store.view.settings.previewWithData"
      :class="{ relative: contentOffset }"
      :style="{ left: contentOffset }"
      :text="text"
    />
    <div
      v-else-if="contentOffset"
      class="relative"
      :style="{ left: contentOffset }"
    >
      {{ text }}
    </div>
    <template v-else>{{ text }}</template>
  </div>
</template>
