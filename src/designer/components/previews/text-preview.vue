<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import { useEditorContext } from '@/designer/context/editor-context'

import type { TextProps } from '../../../elements/shared/text-style'

import { buildTextStyle } from '../../../elements/shared/text-style'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()
const store = useEditorContext().store()

const text = computed(() => {
  const value = props.node.props.text
  return typeof value === 'string' ? value : ''
})

const styleObject = computed(() => {
  return buildTextStyle(props.node.props as unknown as TextProps, props.pxPerMm)
})
</script>

<template>
  <div :style="styleObject">
    <variable-text-preview
      v-if="!store.view.settings.previewWithData"
      :text="text"
    />
    <template v-else>{{ text }}</template>
  </div>
</template>
