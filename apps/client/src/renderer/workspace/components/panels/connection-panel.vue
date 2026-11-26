<script setup lang="ts">
import { computed } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '@/renderer/ui'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  createPairing,
  dispatchMenuAction,
  info,
  pairingApproval,
  revokeTrust,
  run,
  serviceStatus,
  viewLogs,
} = props.workspace
const connectionLabel = computed(() => {
  if (info.value?.connections) {
    return trans('client.connection.connected')
  }
  if (info.value) {
    return trans('client.connection.waiting')
  }
  return trans(
    serviceStatus.value === 'loading'
      ? 'client.workspace.statusLoading'
      : 'client.overview.unavailable',
  )
})
const trustEmptyLabel = computed(() => {
  if (info.value) {
    return trans('client.connection.empty')
  }
  return trans(
    serviceStatus.value === 'loading'
      ? 'client.workspace.statusLoading'
      : 'client.overview.checkService',
  )
})
</script>

<template>
  <client-card class="min-h-[340px] pt-1 pr-5 pb-3">
    <client-heading :title="trans('client.connection.overview')">
      <client-badge :tone="info?.connections ? 'success' : ''">
        {{ connectionLabel }}
      </client-badge>
    </client-heading>
    <client-hint>{{ trans('client.connection.onlineScope') }}</client-hint>
    <div class="mt-2">
      <div
        class="flex items-baseline justify-between gap-4 border-b border-edge py-3"
      >
        <span class="text-ink-muted">
          {{ trans('client.connection.address') }}
        </span>
        <strong class="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
          {{ info?.url ?? '—' }}
        </strong>
      </div>
      <div
        class="flex items-baseline justify-between gap-4 border-b border-edge py-3"
      >
        <span class="text-ink-muted">
          {{ trans('client.connection.count') }}
        </span>
        <strong class="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
          {{ info ? String(info.connections) : '—' }}
        </strong>
      </div>
      <div
        class="flex items-baseline justify-between gap-4 border-b border-edge py-3"
      >
        <span class="text-ink-muted">
          {{ trans('client.connection.lastHeartbeat') }}
        </span>
        <strong class="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
          {{
            info?.lastHeartbeat
              ? new Date(info.lastHeartbeat).toLocaleString()
              : '—'
          }}
        </strong>
      </div>
    </div>
    <div class="mt-4.5 flex flex-wrap gap-2">
      <client-button
        :label="trans('client.connection.generatePairing')"
        :disabled="serviceStatus !== 'running'"
        primary
        @click="run(createPairing)"
      />
      <client-button
        :label="trans('client.configuration.connectionTitle')"
        @click="run(() => dispatchMenuAction('configuration'))"
      />
      <client-button
        :label="trans('client.menu.reconnect')"
        :disabled="serviceStatus === 'loading'"
        @click="run(() => dispatchMenuAction('reconnect'))"
      />
    </div>
    <div
      v-if="info?.pairing"
      class="mt-4 grid gap-1.25 rounded-client-panel border border-client-accent-border bg-accent-subtle p-4 text-ink-dim"
    >
      <span>{{ trans('client.connection.pairingInstructions') }}</span>
      <strong class="text-[25px] tracking-[3px] text-accent">
        {{ info.pairing.code.replace(/(\d{3})(\d{3})/, '$1 $2') }}
      </strong>
      <small>
        {{
          trans('client.connection.pairingExpiry', {
            time: new Date(info.pairing.expiresAt).toLocaleTimeString(),
          })
        }}
      </small>
    </div>
  </client-card>
  <client-card
    class="min-h-[340px] border-l border-edge pt-1 pr-5 pb-3 pl-5 [@media(max-width:800px)]:border-t [@media(max-width:800px)]:border-l-0 [@media(max-width:800px)]:pl-0"
  >
    <t-alert
      v-if="pairingApproval"
      theme="warning"
      :message="trans('client.connection.pending')"
    >
      <p class="m-0 [overflow-wrap:anywhere]">
        {{ pairingApproval.origin }} · {{ pairingApproval.account }}
      </p>
    </t-alert>
    <client-heading :title="trans('client.connection.trustedPlatforms')" />
    <template v-if="info?.trusts.length">
      <article
        v-for="trust in info.trusts"
        :key="trust.id"
        :data-search-value="trust.id"
        class="flex items-center justify-between gap-4 border-b border-edge py-3.5 last:border-b-0 last:pb-0 focus:outline focus:outline-1 focus:outline-focus-border focus:-outline-offset-1"
        data-search-kind="trust"
        tabindex="-1"
      >
        <div class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
          <strong>{{ trust.origin }}</strong>
          <small class="text-ink-muted">
            {{ trust.account || trans('client.connection.missingAccount') }}
          </small>
          <small class="text-ink-muted">
            {{ trans('client.connection.pairedAt') }}
            {{ new Date(trust.createdAt).toLocaleString() }}
          </small>
        </div>
        <div class="flex flex-wrap gap-2">
          <client-button
            :label="trans('client.logs.title')"
            @click="run(() => viewLogs(trust.origin))"
          />
          <client-button
            :label="trans('client.connection.revoke')"
            @click="run(() => revokeTrust(trust.id))"
          />
        </div>
      </article>
    </template>
    <client-hint v-else empty>{{ trustEmptyLabel }}</client-hint>
  </client-card>
</template>
