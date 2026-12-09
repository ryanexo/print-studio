<script setup lang="ts">
import { computed } from 'vue'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '../../shared/contracts'
import type { DesktopUpdateState } from '../../shared/update'

import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'
import NoticeDialog from './notice-dialog.vue'

/** 显示当前升级进度或确认安装，复用工作区的对话框容器。 */
const props = defineProps<{
  request: Extract<
    DesktopDialogRequest,
    { kind: 'update-ready' | 'update-receiving' }
  >
  updateState?: DesktopUpdateState
}>()
const emit = defineEmits<{ complete: [result: DesktopDialogResult] }>()

const progressMessage = computed(() => {
  const update = props.updateState
  if (update?.phase !== 'receiving') {
    return ''
  }
  return trans('client.update.receiving', {
    percent: String(Math.floor((update.received * 100) / update.size)),
    version: update.version,
  })
})
</script>

<template>
  <notice-dialog
    v-if="request.kind === 'update-receiving'"
    :message="progressMessage"
    :title="trans('client.menu.update')"
    @close="emit('complete', null)"
    @confirm="emit('complete', true)"
  />
  <client-dialog
    v-else
    :actions="[
      {
        id: 'discard',
        text: trans('client.update.discard'),
        theme: 'danger',
        variant: 'outline',
      },
    ]"
    :cancel-label="
      request.canInstall ? trans('client.update.later') : undefined
    "
    :confirm-label="
      trans(
        request.canInstall ? 'client.update.install' : 'client.update.close',
      )
    "
    :title="trans('client.menu.update')"
    @action="emit('complete', 'discard')"
    @cancel="emit('complete', null)"
    @confirm="emit('complete', request.canInstall ? true : null)"
  >
    <p>
      {{
        trans(
          request.canInstall
            ? 'client.update.ready'
            : 'client.update.verifiedOnly',
          { version: request.version },
        )
      }}
    </p>
  </client-dialog>
</template>
