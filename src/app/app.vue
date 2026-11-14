<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref } from 'vue'

import { ErrorBoundary } from '@/components/error-fallback'
import { PopupContainerKey } from '@/components/popup-layer/container'
import { describeError } from '@/core/errors'
import { registerDragScope } from '@/core/pointer-drag'
import DesignerShell from '@/designer/components/designer-shell.vue'
import FallbackBlock from '@/designer/components/ui/fallback-block.vue'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { getErrorRuntime } from '@/designer/plugins/error-handling'
import { trans } from '@/locales/runtime'

const errors = getErrorRuntime()
const ctx = useEditorContext()
const root = ref<HTMLElement>()
let disposeDragScope: (() => void) | undefined

/** 根级恢复：整页重载是最可靠的兜底 */
function reload(): void {
  window.location.reload()
}

provide(PopupContainerKey, () => root.value)

onMounted(() => {
  if (root.value) {
    disposeDragScope = registerDragScope(root.value, ctx.events)
  }
})

onBeforeUnmount(() => {
  disposeDragScope?.()
})
</script>

<template>
  <!-- 根边界：全局兜底的最后一道防线，任何漏网错误不再白屏 -->
  <div ref="root" class="app-root">
    <error-boundary :runtime="errors">
      <designer-shell />
      <template #fallback="{ error, reset }">
        <div
          class="flex h-screen flex-col items-center justify-center gap-4 bg-app text-ink"
        >
          <fallback-block
            :detail="describeError(error)"
            :retry-text="trans('app.app.reloadButton')"
            :title="trans('app.app.fatalErrorTitle')"
            @retry="reload"
          />
          <t-button
            variant="text"
            class="text-[12px] text-ink-dim underline-offset-2 hover:text-accent hover:underline"
            type="button"
            @click="reset"
          >
            <template #icon><icon name="loop" class="h-3.5 w-3.5" /></template>
            {{ trans('app.app.resetInterfaceButton') }}
          </t-button>
        </div>
      </template>
    </error-boundary>
  </div>
</template>

<style scoped>
.app-root {
  --popup-mask-min-width: var(--designer-min-width, 0px);
  --popup-mask-min-height: var(--designer-min-height, 0px);

  position: relative;
  isolation: isolate;
  height: 100%;
}
</style>
