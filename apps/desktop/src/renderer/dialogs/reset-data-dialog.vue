<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { ref } from 'vue'

import type { ResetDataRequest } from '@/shared/preferences'

import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { RESET_CONFIRMATION } from '@/shared/preferences'

import ClientDialog from './client-dialog.vue'

/** 逐字确认数据重置，并选择是否重新启动。 */
const emit = defineEmits<{ cancel: []; confirm: [request: ResetDataRequest] }>()
const confirmation = ref('')
const restart = ref(false)

/** 只提交完全匹配的确认文案。 */
function confirm(): void {
  if (confirmation.value === RESET_CONFIRMATION) {
    emit('confirm', {
      confirmation: confirmation.value,
      restart: restart.value,
    })
  }
}
</script>

<template>
  <client-dialog
    :title="trans('client.configuration.resetData')"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.configuration.resetData')"
    :confirm-disabled="confirmation !== RESET_CONFIRMATION"
    confirm-theme="danger"
    @cancel="emit('cancel')"
    @confirm="confirm"
  >
    <div class="grid gap-3">
      <p class="m-0">{{ trans('client.configuration.resetDataHint') }}</p>
      <label for="reset-confirmation">
        {{
          trans('client.configuration.resetDataPrompt', {
            phrase: RESET_CONFIRMATION,
          })
        }}
      </label>
      <t-input
        v-model="confirmation"
        v-input-attributes="{
          id: 'reset-confirmation',
          'aria-describedby': 'reset-restart-hint',
        }"
        autocomplete="off"
        @enter="confirm"
      />
      <t-checkbox v-model="restart">
        {{ trans('client.configuration.restartAfterReset') }}
      </t-checkbox>
      <p id="reset-restart-hint" class="m-0">
        {{ trans('client.configuration.resetRestartHint') }}
      </p>
    </div>
  </client-dialog>
</template>
