<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'

import type { HtmlPrintArtifact } from '@/shared/contracts'

import ClientIcon from '@/renderer/components/client-icon.vue'
import PrintHtmlPreview from '@/renderer/components/printing/print-html-preview.vue'
import { decodeJobArtifact } from '@/renderer/services/job-artifact'

import { label } from './job-labels'

const PrintSheetPreview = defineAsyncComponent(async () => {
  const module =
    await import('@/renderer/components/printing/print-sheet-preview.vue')
  return module.default
})

/** 展示任务执行尝试保存的渲染产物；数据由调用方按需加载。 */
const props = defineProps<{
  /** 返回 base64 编码的产物；产物已清理或读取失败时返回 null。 */
  load: () => Promise<null | string>
  title: string
}>()
const emit = defineEmits<{ close: [] }>()
const pdf = ref('')
const html = ref<HtmlPrintArtifact>()
const failed = ref(false)
const loading = ref(false)

watch(
  () => props.load,
  (load, _, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    loading.value = true
    failed.value = false
    pdf.value = ''
    html.value = undefined
    void load()
      .then((content) => {
        if (!active) {
          return
        }
        if (content) {
          const decoded = decodeJobArtifact(content)
          if (decoded.format === 'html') {
            html.value = decoded.artifact
          } else {
            pdf.value = content
          }
        } else {
          failed.value = true
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          console.error('Job preview failed', cause)
          failed.value = true
        }
      })
      .finally(() => {
        if (active) {
          loading.value = false
        }
      })
  },
  { immediate: true },
)
</script>

<template>
  <t-dialog
    attach="body"
    :aria-label="title"
    aria-modal="true"
    class="client-dialog"
    close-on-esc-keydown
    :close-on-overlay-click="false"
    :close-btn="false"
    dialog-class-name="client-dialog-card client-dialog-card--wide"
    :draggable="false"
    :footer="true"
    placement="center"
    role="dialog"
    tabindex="-1"
    :visible="true"
    @close="emit('close')"
  >
    <template #header>
      <h2 class="m-0 flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
        <client-icon class="size-4 shrink-0 text-ink-muted" name="document" />
        <span class="min-w-0 truncate">{{ title }}</span>
      </h2>
    </template>
    <div class="grid min-w-0 gap-2 text-sm" :aria-busy="loading">
      <t-alert
        v-if="failed"
        role="alert"
        theme="warning"
        :message="label('previewUnavailable')"
      />
      <t-alert
        v-else-if="loading"
        theme="info"
        :message="label('previewLoading')"
      />
      <print-html-preview
        v-else-if="html"
        :html="html.html"
        :pages="html.pages"
        :sheet="html.sheet"
        :grayscale="html.grayscale"
      />
      <print-sheet-preview v-else-if="pdf" :pdf="pdf" />
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <t-button theme="primary" variant="base" @click="emit('close')">
          {{ label('close') }}
        </t-button>
      </div>
    </template>
  </t-dialog>
</template>
