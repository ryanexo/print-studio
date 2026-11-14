<script setup lang="ts">
import { useEditorContext } from '@/designer/context/editor-context'

import PrintPreviewDialog from './print-preview-dialog.vue'
import { createDocumentPreviewSource } from './use-document-preview'

const props = defineProps<{ timeoutMs?: number }>()
const emit = defineEmits<{
  error: [error: unknown]
  ready: [element: HTMLIFrameElement, warnings: string[]]
}>()
const source = createDocumentPreviewSource(useEditorContext())
</script>

<template>
  <print-preview-dialog
    :source="source"
    :timeout-ms="props.timeoutMs"
    @error="emit('error', $event)"
    @ready="(element, warnings) => emit('ready', element, warnings)"
  />
</template>
