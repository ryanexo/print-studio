<script setup lang="ts">
import { ref } from 'vue'

import type { JobHistoryRange } from '@/shared/preferences'

import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { JOB_HISTORY_RANGES } from '@/shared/preferences'

import ClientDialog from './client-dialog.vue'

/** 确认按选中的结束时间范围清理任务历史。 */
const emit = defineEmits<{ cancel: []; confirm: [range: JobHistoryRange] }>()
const range = ref<JobHistoryRange>('hour')
</script>

<template>
  <client-dialog
    :title="trans('client.configuration.clearJobHistory')"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.configuration.clearHistoryConfirm')"
    confirm-theme="danger"
    @cancel="emit('cancel')"
    @confirm="emit('confirm', range)"
  >
    <div class="grid gap-3">
      <p class="m-0">{{ trans('client.configuration.clearHistoryHint') }}</p>
      <label for="history-range">
        {{ trans('client.configuration.historyRange') }}
      </label>
      <t-select
        v-model="range"
        v-input-attributes="{ id: 'history-range' }"
        :options="
          JOB_HISTORY_RANGES.map((value) => ({
            label: trans(`client.configuration.historyRanges.${value}`),
            value,
          }))
        "
      />
    </div>
  </client-dialog>
</template>
