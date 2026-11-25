<script setup lang="ts">
import type { PairingApproval } from '../../shared/contracts'

import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

defineProps<{ request: PairingApproval }>()
const emit = defineEmits<{ complete: [approved: boolean] }>()
</script>

<template>
  <ClientDialog
    :cancel-label="trans('client.approval.reject')"
    :confirm-label="trans('client.approval.allow')"
    :title="trans('client.approval.title')"
    @cancel="emit('complete', false)"
    @confirm="emit('complete', true)"
  >
    <p class="client__modal-description">
      {{ trans('client.approval.description') }}
    </p>
    <div class="client__approval-details">
      <div class="client__row">
        <span>{{ trans('client.approval.origin') }}</span>
        <strong>{{ request.origin }}</strong>
      </div>
      <div class="client__row">
        <span>{{ trans('client.approval.account') }}</span>
        <strong>
          {{ request.account || trans('client.connection.missingAccount') }}
        </strong>
      </div>
    </div>
    <p class="client__muted">{{ trans('client.approval.permissions') }}</p>
  </ClientDialog>
</template>
