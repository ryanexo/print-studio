<script setup lang="ts">
import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'
import { ClientButton, ClientCard } from '../../ui'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { dispatchMenuAction, logs, run } = props.workspace
</script>

<template>
  <div class="client__panel-actions">
    <ClientButton
      :label="trans('client.logs.refresh')"
      @click="run(() => dispatchMenuAction('logs'))"
    />
  </div>
  <ClientCard class="client__card--list">
    <p v-if="!logs.length" class="client__empty">
      {{ trans('client.logs.empty') }}
    </p>
    <p v-for="(entry, index) in logs" v-else :key="index" class="client__log">
      {{ entry }}
    </p>
  </ClientCard>
</template>
