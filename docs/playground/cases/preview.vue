<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { createDesigner } from '@printstack/print-studio'

import { buildOrder, orderInput } from '../../examples/snippets/order'
import { createPreviewController } from '../snippets/output'

const studio = createDesigner({ storage: false })
buildOrder(studio)

const status = ref('选择预览方式后点击按钮')
const busy = ref(false)
const previewHost = ref<HTMLElement>()
let preview: ReturnType<typeof createPreviewController> | undefined

async function openPreview(mode: 'iframe' | 'designer', embed: boolean) {
  busy.value = true
  status.value = '正在打开预览…'
  try {
    await document.fonts.ready
    preview ??= createPreviewController(studio)
    await preview.show(orderInput, mode, embed ? previewHost.value : undefined)
    if (mode === 'designer') {
      status.value =
        '完整打印预览已打开（designer 模式，独立挂载，无需挂载设计器）'
    } else if (embed) {
      status.value = '预览已打开（iframe 模式，嵌入容器）'
    } else {
      status.value = '预览已打开（iframe 模式，全屏遮罩，点右上角 × 关闭）'
    }
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error)
    await studio.errors.capture(error, { source: 'docs.previewCase' })
  } finally {
    busy.value = false
  }
}

function closePreview() {
  preview?.close()
  status.value = '预览已关闭'
}

onScopeDispose(() => {
  preview?.close()
  studio.dispose()
})
</script>

<template>
  <main class="ps-preview-case ps-pg-page">
    <div class="ps-pg-toolbar">
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="openPreview('iframe', false)"
      >
        预览（全屏遮罩）
      </button>
      <button
        class="ps-pg-button"
        :disabled="busy"
        type="button"
        @click="openPreview('iframe', true)"
      >
        预览（嵌入容器）
      </button>
      <button
        class="ps-pg-button ps-pg-button--primary"
        :disabled="busy"
        type="button"
        @click="openPreview('designer', true)"
      >
        designer 模式完整打印预览
      </button>
      <button
        class="ps-pg-button ps-pg-button--ghost"
        :disabled="busy"
        type="button"
        @click="closePreview"
      >
        关闭预览
      </button>
    </div>
    <p class="ps-pg-status" role="status">
      <span class="ps-pg-status__dot" />
      {{ status }}
    </p>
    <div ref="previewHost" data-testid="preview-container" />
  </main>
</template>

<style scoped>
.ps-preview-case > [data-testid='preview-container'] {
  position: relative;
  flex: 1 1 0;
  min-height: 420px;
  border: 1px solid var(--pg-border);
  border-radius: var(--pg-radius);
  overflow: hidden;
}
</style>
