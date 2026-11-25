<script setup lang="ts">
import { computed } from 'vue'

import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '../../ui'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  createPairing,
  dispatchMenuAction,
  info,
  revokeTrust,
  run,
  section,
  serviceStatus,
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
  <ClientCard>
    <ClientHeading :title="trans('client.connection.overview')">
      <ClientBadge :tone="info?.connections ? 'success' : ''">
        {{ connectionLabel }}
      </ClientBadge>
    </ClientHeading>
    <div class="client__details">
      <div class="client__row">
        <span>{{ trans('client.connection.address') }}</span>
        <strong>{{ info?.url ?? '—' }}</strong>
      </div>
      <div class="client__row">
        <span>{{ trans('client.connection.count') }}</span>
        <strong>{{ info ? String(info.connections) : '—' }}</strong>
      </div>
      <div class="client__row">
        <span>{{ trans('client.connection.lastHeartbeat') }}</span>
        <strong>
          {{
            info?.lastHeartbeat
              ? new Date(info.lastHeartbeat).toLocaleString()
              : '—'
          }}
        </strong>
      </div>
    </div>
    <div class="client__card-actions">
      <ClientButton
        :label="trans('client.connection.generatePairing')"
        primary
        @click="run(createPairing)"
      />
      <ClientButton
        :label="trans('client.configuration.title')"
        @click="section = 'configuration'"
      />
      <ClientButton
        :label="trans('client.menu.reconnect')"
        @click="run(() => dispatchMenuAction('reconnect'))"
      />
    </div>
    <div v-if="info?.pairing" class="client__pairing">
      <span>{{ trans('client.connection.pairingInstructions') }}</span>
      <strong>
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
  </ClientCard>
  <ClientCard>
    <ClientHeading :title="trans('client.connection.trustedPlatforms')" />
    <template v-if="info?.trusts.length">
      <article
        v-for="trust in info.trusts"
        :key="trust.id"
        class="client__list-item"
      >
        <div class="client__item-main">
          <strong>{{ trust.origin }}</strong>
          <small>
            {{ trust.account || trans('client.connection.missingAccount') }}
          </small>
        </div>
        <ClientButton
          :label="trans('client.connection.revoke')"
          @click="run(() => revokeTrust(trust.id))"
        />
      </article>
    </template>
    <ClientHint v-else empty>{{ trustEmptyLabel }}</ClientHint>
  </ClientCard>
</template>
