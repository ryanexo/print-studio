<script setup lang="ts">
import { useKeyboardShortcuts } from '@printstack/ui'
import { onMounted, ref } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '@/shared/contracts'

import NoticeDialog from './notice-dialog.vue'
import PairingApprovalDialog from './pairing-approval-dialog.vue'
import PrinterSelectionDialog from './printer-selection-dialog.vue'
import PromptDialog from './prompt-dialog.vue'

const request = ref<DesktopDialogRequest>()
const selectedName = ref('')
const error = ref('')

function complete(result: DesktopDialogResult): void {
  window.desktopDialog.complete(result)
}
useKeyboardShortcuts([{ run: () => complete(null), shortcut: 'Escape' }], {
  target: () => document,
})

onMounted(() => {
  void window.desktopDialog.getRequest().then(
    (value) => {
      request.value = value
      document.title = value.title
    },
    (cause: unknown) => {
      error.value = cause instanceof Error ? cause.message : String(cause)
    },
  )
})
</script>

<template>
  <p v-if="!request && error" role="alert">{{ error }}</p>
  <notice-dialog
    v-else-if="request?.kind === 'notice'"
    :cancel-label="request.cancelLabel"
    :confirm-label="request.confirmLabel"
    :message="request.message"
    :title="request.title"
    @close="complete(null)"
    @confirm="complete(true)"
  />
  <pairing-approval-dialog
    v-else-if="request?.kind === 'pairing'"
    :request="request.request"
    @complete="complete($event ? true : null)"
  />
  <prompt-dialog
    v-else-if="request?.kind === 'prompt'"
    :cancel-label="request.cancelLabel"
    :confirm-label="request.confirmLabel"
    :default-value="request.defaultValue"
    :message="request.message"
    :placeholder="request.placeholder"
    :title="request.title"
    @close="complete(null)"
    @confirm="complete"
  />
  <printer-selection-dialog
    v-else-if="request?.kind === 'printer'"
    :request="request.request"
    :selected-name="selectedName"
    @complete="complete"
    @select="selectedName = $event"
  />
</template>
