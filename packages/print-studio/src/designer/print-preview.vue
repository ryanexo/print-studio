<script setup lang="ts">
import { provide, reactive, ref } from 'vue'

import type { DesignerFrameProps } from './frame/view'

import { PopupContainerKey } from '../components/popup-layer/container'
import { ClassPrefixKey } from '../composables/use-class-prefix'
import { ZIndexKey } from '../composables/use-z-index'
import { prefixBem, resolveClassPrefix } from '../core/bem'
import { createZIndexState, ZIndexManager } from '../core/z-index'
import PrintPreviewDialog from './components/dialogs/print-preview-dialog.vue'
import { useTheme } from './composables/use-theme'
import { DEFAULT_THEME_MODE } from './config/theme'

const props = defineProps<DesignerFrameProps>()
const root = ref<HTMLElement>()
const zIndex = new ZIndexManager(reactive(createZIndexState()))
const classPrefix = resolveClassPrefix(props.classPrefix)

function bem(name: string): string {
  return prefixBem(name, classPrefix)
}

useTheme(
  () => props.preview?.themeMode ?? DEFAULT_THEME_MODE,
  (error) => props.preview?.source.capture(error),
)

provide(ZIndexKey, zIndex)
provide(ClassPrefixKey, classPrefix)
provide(PopupContainerKey, () => root.value)
</script>

<template>
  <div
    ref="root"
    data-print-studio
    class="relative w-full h-full"
    :class="bem('print-preview')"
  >
    <print-preview-dialog
      v-if="props.preview"
      :source="props.preview.source"
      :dialog="props.preview.dialog"
      :timeout-ms="props.preview.timeoutMs"
      @ready="props.preview.onReady"
      @error="props.preview.onError"
    />
  </div>
</template>
