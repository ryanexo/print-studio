<script setup lang="ts">
import type { PairingApproval } from '../../shared/contracts'

import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

defineProps<{ request: PairingApproval }>()
const emit = defineEmits<{ complete: [approved: boolean] }>()
</script>

<template>
  <client-dialog
    :cancel-label="trans('client.approval.reject')"
    :confirm-label="trans('client.approval.allow')"
    :title="trans('client.approval.title')"
    @cancel="emit('complete', false)"
    @confirm="emit('complete', true)"
  >
    <p class="whitespace-pre-line text-ink-dim [overflow-wrap:anywhere]">
      {{ trans('client.approval.description') }}
    </p>
    <div class="my-4">
      <div
        class="flex items-baseline justify-between gap-4 border-b border-edge py-3"
      >
        <span class="text-ink-muted">
          {{ trans('client.approval.origin') }}
        </span>
        <strong class="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
          {{ request.origin }}
        </strong>
      </div>
      <div
        class="flex items-baseline justify-between gap-4 border-b border-edge py-3"
      >
        <span class="text-ink-muted">
          {{ trans('client.approval.account') }}
        </span>
        <strong class="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
          {{ request.account || trans('client.connection.missingAccount') }}
        </strong>
      </div>
    </div>
    <p class="whitespace-pre-line text-ink-muted [overflow-wrap:anywhere]">
      {{ trans('client.approval.permissions') }}
    </p>
  </client-dialog>
</template>
