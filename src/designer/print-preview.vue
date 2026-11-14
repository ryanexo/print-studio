<script setup lang="ts">
import { provide, reactive, ref } from 'vue'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { ZIndexKey } from '@/composables/use-z-index'
import { createZIndexState, ZIndexManager } from '@/core/z-index'

import type { DesignerFrameProps } from './frame/view'

import PrintPreviewDialog from './components/dialogs/print-preview-dialog.vue'
import { useTheme } from './composables/use-theme'

const props = defineProps<DesignerFrameProps>()
const root = ref<HTMLElement>()
const zIndex = new ZIndexManager(reactive(createZIndexState()))

useTheme(
  () => props.preview?.themeMode ?? 'dark',
  (error) => props.preview?.source.capture(error),
)

provide(ZIndexKey, zIndex)
provide(PopupContainerKey, () => root.value)
</script>

<template>
  <div ref="root" class="print-preview">
    <print-preview-dialog
      v-if="props.preview"
      :source="props.preview.source"
      :timeout-ms="props.preview?.timeoutMs"
      @ready="props.preview?.onReady"
      @error="props.preview.onError"
    />
  </div>
</template>

<style scoped>
.print-preview {
  position: relative;
  width: 100%;
  height: 100%;
}
</style>
