<script setup lang="ts">
import { computed, ref } from 'vue'

import type { WindowCloseChoice } from '../../shared/preferences'
import type { ButtonAction } from '../components'

import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

/** 选择如何关闭工作区，并选择是否保存该行为。 */
const props = defineProps<{ canHide: boolean }>()
const emit = defineEmits<{
  complete: [
    result: null | { closeChoice: WindowCloseChoice; remember: boolean },
  ]
}>()
const rememberClose = ref(false)
const actions = computed<ButtonAction[]>(() => {
  if (!props.canHide) {
    return []
  }
  return [
    {
      id: 'tray',
      text: trans('client.configuration.closeHide'),
      theme: 'default',
      variant: 'outline',
    },
  ]
})

/** 返回已选行为和偏好，交由窗口流程保存和执行。 */
function choose(closeChoice: WindowCloseChoice): void {
  emit('complete', { closeChoice, remember: rememberClose.value })
}
</script>

<template>
  <client-dialog
    :title="trans('client.configuration.closeTitle')"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.workspace.closeWindow')"
    confirm-theme="danger"
    actions-after-cancel
    :actions="actions"
    @action="choose('hide')"
    @cancel="emit('complete', null)"
    @confirm="choose('exit')"
  >
    <div class="grid gap-3">
      <p class="m-0">
        {{
          trans(
            canHide
              ? 'client.configuration.closeWithTrayHint'
              : 'client.configuration.closeExitHint',
          )
        }}
      </p>
      <t-checkbox v-model="rememberClose">
        {{ trans('client.configuration.closeRemember') }}
      </t-checkbox>
    </div>
  </client-dialog>
</template>
