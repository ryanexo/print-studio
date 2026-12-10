<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onErrorCaptured,
  ref,
  useTemplateRef,
} from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '../../shared/contracts'
import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

import ClearJobHistoryDialog from './clear-job-history-dialog.vue'
import CloseWorkspaceDialog from './close-workspace-dialog.vue'
import JobReprintDialog from './job-reprint-dialog.vue'
import ListenerDialog from './listener-dialog.vue'
import NoticeDialog from './notice-dialog.vue'
import PairingApprovalDialog from './pairing-approval-dialog.vue'
import PrinterSelectionDialog from './printer-selection-dialog.vue'
import PromptDialog from './prompt-dialog.vue'
import QuickPrintDialog from './quick-print-dialog.vue'
import ResetDataDialog from './reset-data-dialog.vue'
import TlsCertificateGuideDialog from './tls-certificate-guide-dialog.vue'
import UpdateDialog from './update-dialog.vue'

/** 渲染队列当前的工作区弹层，并返回用户操作结果。 */
const props = defineProps<{
  request: DesktopDialogRequest
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'printers' | 'printersStatus' | 'refreshPrinters' | 'run' | 'updateState'
  >
}>()
const emit = defineEmits<{
  complete: [id: string, result: DesktopDialogResult]
  failed: [cause: unknown]
  presented: [id: string]
}>()
const selectedName = ref('')
const host = useTemplateRef<HTMLElement>('host')
let disposed = false
let failed = false

/** 将结果关联到当前请求，避免影响队列中的其他弹层。 */
function complete(result: DesktopDialogResult): void {
  emit('complete', props.request.id, result)
}

/** 渲染失败按取消结算；延迟到当前 Vue 更新结束后再推进队列。 */
function fail(cause: unknown): void {
  if (failed || disposed) {
    return
  }
  failed = true
  queueMicrotask(() => {
    if (!disposed) {
      complete(null)
      emit('failed', cause)
    }
  })
}

onErrorCaptured((cause) => {
  fail(cause)
  return false
})
onBeforeUnmount(() => {
  disposed = true
})
// 即使挂载过程中断、没有触发子组件钩子，也不允许无面板的请求锁住工作区。
void nextTick().then(() => {
  if (disposed || failed) {
    return
  }
  if (!host.value?.querySelector('[role="dialog"]')) {
    fail(new Error('Workspace dialog did not mount'))
    return
  }
  emit('presented', props.request.id)
}, fail)
</script>

<template>
  <div ref="host">
    <notice-dialog
      v-if="request.kind === 'notice'"
      :cancel-label="request.cancelLabel"
      :confirm-label="request.confirmLabel"
      :confirm-theme="request.confirmTheme"
      :message="request.message"
      :title="request.title"
      @close="complete(null)"
      @confirm="complete(true)"
    />
    <update-dialog
      v-else-if="
        request.kind === 'update-ready' || request.kind === 'update-receiving'
      "
      :request="request"
      :update-state="workspace.updateState.value"
      @complete="complete"
    />
    <close-workspace-dialog
      v-else-if="request.kind === 'close-workspace'"
      :can-hide="request.canHide"
      @complete="complete"
    />
    <clear-job-history-dialog
      v-else-if="request.kind === 'clear-job-history'"
      @cancel="complete(null)"
      @confirm="complete"
    />
    <tls-certificate-guide-dialog
      v-else-if="request.kind === 'tls-certificate-guide'"
      :request="request"
      @close="complete(null)"
    />
    <reset-data-dialog
      v-else-if="request.kind === 'reset-data'"
      @cancel="complete(null)"
      @confirm="complete"
    />
    <job-reprint-dialog
      v-else-if="request.kind === 'job-reprint'"
      :request="request.request"
      :printers="workspace.printers.value"
      :printers-ready="workspace.printersStatus.value === 'ready'"
      @close="complete(null)"
      @confirm="complete"
      @refresh-printers="workspace.run(() => workspace.refreshPrinters(true))"
    />
    <listener-dialog
      v-else-if="request.kind === 'listener'"
      :address="request.address"
      @cancel="complete(null)"
      @confirm="complete"
    />
    <pairing-approval-dialog
      v-else-if="request.kind === 'pairing'"
      :request="request.request"
      @complete="complete($event ? true : null)"
    />
    <prompt-dialog
      v-else-if="request.kind === 'prompt'"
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
      v-else-if="request.kind === 'printer'"
      :request="request.request"
      :selected-name="selectedName"
      @complete="complete"
      @select="selectedName = $event"
    />
    <quick-print-dialog
      v-else
      :request="request.request"
      @complete="complete"
    />
  </div>
</template>
