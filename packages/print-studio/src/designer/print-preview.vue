<script setup lang="ts">
import { provide, reactive, ref } from 'vue'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { ClassPrefixKey } from '@/composables/use-class-prefix'
import { ZIndexKey } from '@/composables/use-z-index'
import { prefixBem, resolveClassPrefix } from '@/core/bem'
import { createZIndexState, ZIndexManager } from '@/core/z-index'

import type { DesignerFrameProps } from './frame/view'

import PrintPreviewDialog from './components/dialogs/print-preview-dialog.vue'
import { useTheme } from './composables/use-theme'

const props = defineProps<DesignerFrameProps>()
const root = ref<HTMLElement>()
const zIndex = new ZIndexManager(reactive(createZIndexState()))
const classPrefix = resolveClassPrefix(props.classPrefix)
const bem = (name: string) => prefixBem(name, classPrefix)

useTheme(
  () => props.preview?.themeMode ?? 'dark',
  (error) => props.preview?.source.capture(error),
)

provide(ZIndexKey, zIndex)
provide(ClassPrefixKey, classPrefix)
provide(PopupContainerKey, () => root.value)
</script>

<template>
  <div ref="root" class="relative w-full h-full" :class="bem('print-preview')">
    <t-config-provider :global-config="{ classPrefix }">
      <print-preview-dialog
        v-if="props.preview"
        :source="props.preview.source"
        :timeout-ms="props.preview?.timeoutMs"
        @ready="props.preview?.onReady"
        @error="props.preview.onError"
      />
    </t-config-provider>
  </div>
</template>
