<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import { renderRichTextLayoutHtml } from '@/core/render/rich-text-layout'
import { useEditorContext } from '@/designer/context/editor-context'

import type { TextProps } from '../../../elements/shared/text-style'

import { buildTextStyle, layoutText } from '../../../elements/shared/text-style'
import VariableTextPreview from '../variable-text/variable-text-preview.vue'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()
const store = useEditorContext().store()

const text = computed(() => {
  const content = (props.node.props as unknown as TextProps).content
  return content.format === 'plain' ? content.value : ''
})
const html = computed(() => {
  return renderRichTextLayoutHtml(
    layoutText(
      props.node.props as unknown as TextProps,
      props.node.width,
      'box',
    ),
    props.pxPerMm,
  )
})

const styleObject = computed(() => {
  return buildTextStyle(props.node.props as unknown as TextProps, props.pxPerMm)
})
</script>

<template>
  <div :style="styleObject">
    <variable-text-preview
      v-if="
        !store.view.settings.previewWithData &&
        (node.props as unknown as TextProps).content.format === 'plain'
      "
      :text="text"
    />
    <template
      v-else-if="
        (node.props as unknown as TextProps).content.format === 'plain' &&
        !node.props.fragment
      "
    >
      {{ text }}
    </template>
    <!-- eslint-disable vue/no-v-html -- Shared renderer escapes text and attributes. -->
    <div
      v-else
      class="text-preview__rich-content"
      style="flex-shrink: 0"
      v-html="html"
    ></div>
    <!-- eslint-enable vue/no-v-html -->
  </div>
</template>

<style scoped>
.text-preview__rich-content :deep(*) {
  cursor: inherit !important;
}
</style>
