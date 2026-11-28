<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import type { PrintPreviewData } from '@/shared/contracts'
import type { PrintPreviewApi } from '@/shared/print-preview'

import PrintSheetPreview from '../components/printing/print-sheet-preview.vue'
import { trans } from '../locales/runtime'
import { describePrintSettings } from '../utils/print-settings-labels'

/** 兼供尚未在工作区确认的队列任务使用的独立预览页。 */
const api: PrintPreviewApi = window.printPreview
const preview = shallowRef<PrintPreviewData>()
const ready = ref(false)
const failed = ref(false)
const confirming = ref(false)
const confirmationError = ref(false)
const parameters = computed(() =>
  describePrintSettings(preview.value?.settings),
)
let disposed = false

/** 预览无法完成时结束队列等待。 */
function reportFailure(): void {
  failed.value = true
  void api.fail().catch((cause: unknown) => {
    if (!disposed) {
      console.error('Failed to report print preview error', cause)
    }
  })
}

/** 从对应预览会话读取版面。 */
async function loadPreview(): Promise<void> {
  try {
    const data = await api.getData()
    if (!disposed) {
      preview.value = data
    }
  } catch (error) {
    if (!disposed) {
      console.error('Failed to load print preview', error)
      reportFailure()
    }
  }
}

/** 将本窗口的确认发送给队列；未确认时可直接关闭。 */
async function confirm(): Promise<void> {
  if (!ready.value || failed.value || confirming.value) {
    return
  }
  confirming.value = true
  confirmationError.value = false
  try {
    await api.confirm()
  } catch (error) {
    if (!disposed) {
      console.error('Failed to confirm print preview', error)
      confirmationError.value = true
      confirming.value = false
    }
  }
}

/** 关闭预览窗口，使队列结束等待。 */
function close(): void {
  window.close()
}

onMounted(loadPreview)
onBeforeUnmount(() => {
  disposed = true
})
</script>

<template>
  <main class="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-app text-ink">
    <header
      class="flex flex-wrap items-center justify-between gap-3 border-b border-edge p-4"
    >
      <div class="min-w-0">
        <h1 class="m-0 text-lg font-semibold">
          {{ trans('client.printPreview.title') }}
        </h1>
        <p v-if="preview" class="m-0 break-all text-sm text-ink-dim">
          {{
            trans('client.printPreview.target', {
              copies: String(preview.copies),
              printer: preview.printerName,
            })
          }}
        </p>
      </div>
    </header>
    <section class="overflow-auto p-4">
      <print-sheet-preview
        v-if="preview"
        :pdf="preview.pdf"
        :grayscale="preview.settings?.grayscale"
        :disabled="confirming"
        @ready="ready = $event"
        @failure="reportFailure"
      />
      <t-alert
        v-else-if="failed"
        role="alert"
        theme="error"
        :message="trans('client.printPreview.loadError')"
      />
      <p v-else role="status" class="text-center text-ink-dim">
        {{ trans('client.printPreview.loading') }}
      </p>
    </section>
    <footer class="border-t border-edge p-4">
      <dl
        v-if="preview"
        class="mb-3 grid grid-cols-2 gap-2 text-sm @min-[600px]:grid-cols-4"
      >
        <div
          v-for="parameter in parameters"
          :key="parameter.label"
          class="min-w-0"
        >
          <dt class="text-ink-dim">{{ parameter.label }}</dt>
          <dd class="m-0 break-words">{{ parameter.value }}</dd>
        </div>
      </dl>
      <div class="flex flex-wrap items-center justify-end gap-3">
        <p
          v-if="confirmationError"
          role="alert"
          class="mr-auto text-client-danger"
        >
          {{ trans('client.printPreview.confirmError') }}
        </p>
        <t-button variant="outline" :disabled="confirming" @click="close">
          {{ trans('client.selection.cancel') }}
        </t-button>
        <t-button
          theme="primary"
          :disabled="!ready || failed"
          :loading="confirming"
          @click="confirm"
        >
          {{ trans('client.quickPrint.confirmPrint') }}
        </t-button>
      </div>
    </footer>
  </main>
</template>
