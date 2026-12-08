<script setup lang="ts">
import { ref } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '../../shared/contracts'
import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

import { trans } from '../locales/runtime'
import ClearJobHistoryDialog from './clear-job-history-dialog.vue'
import ClientDialog from './client-dialog.vue'
import JobReprintDialog from './job-reprint-dialog.vue'
import ListenerDialog from './listener-dialog.vue'
import NoticeDialog from './notice-dialog.vue'
import PairingApprovalDialog from './pairing-approval-dialog.vue'
import PrinterSelectionDialog from './printer-selection-dialog.vue'
import PromptDialog from './prompt-dialog.vue'
import QuickPrintDialog from './quick-print-dialog.vue'
import ResetDataDialog from './reset-data-dialog.vue'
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
}>()
const selectedName = ref('')

/** 将结果关联到当前请求，避免影响队列中的其他弹层。 */
function complete(result: DesktopDialogResult): void {
  emit('complete', props.request.id, result)
}
</script>

<template>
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
  <client-dialog
    v-else-if="request.kind === 'close-workspace'"
    :title="trans('client.configuration.closeTitle')"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.configuration.closeExit')"
    :actions="
      request.canHide
        ? [
            {
              id: 'tray',
              text: trans('client.configuration.closeHide'),
              theme: 'default',
              variant: 'outline',
            },
          ]
        : []
    "
    @action="complete('hide')"
    @cancel="complete(null)"
    @confirm="complete(true)"
  >
    <p>
      {{
        trans(
          request.canHide
            ? 'client.configuration.closeWithTrayHint'
            : 'client.configuration.closeExitHint',
        )
      }}
    </p>
  </client-dialog>
  <clear-job-history-dialog
    v-else-if="request.kind === 'clear-job-history'"
    @cancel="complete(null)"
    @confirm="complete"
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
  <quick-print-dialog v-else :request="request.request" @complete="complete" />
</template>
