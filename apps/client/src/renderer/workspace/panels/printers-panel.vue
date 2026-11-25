<script setup lang="ts">
import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'
import { ClientBadge, ClientButton, ClientCard, ClientHeading } from '../../ui'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  printers,
  printersStatus,
  printTestPage,
  refreshPrinters,
  run,
  selectedPrinter,
} = props.workspace
</script>

<template>
  <ClientCard>
    <ClientHeading
      :description="trans('client.devices.description')"
      :title="trans('client.devices.title')"
    >
      <ClientButton
        :label="trans('client.printers.refresh')"
        @click="run(refreshPrinters)"
      />
    </ClientHeading>
    <p v-if="printersStatus === 'loading'" class="client__empty">
      {{ trans('client.devices.loading') }}
    </p>
    <p v-else-if="printersStatus === 'unavailable'" class="client__empty">
      {{ trans('client.overview.printersUnavailable') }}
    </p>
    <p v-else-if="!printers.length" class="client__empty">
      {{ trans('client.devices.empty') }}
    </p>
    <div v-else class="client__device-list">
      <button
        v-for="printer in printers"
        :key="printer.name"
        :aria-pressed="printer.name === selectedPrinter"
        :class="[
          'client__device',
          { 'is-selected': printer.name === selectedPrinter },
        ]"
        type="button"
        @click="selectedPrinter = printer.name"
      >
        <span class="client__item-main">
          <strong>{{ printer.displayName || printer.name }}</strong>
          <small>{{ printer.description || printer.name }}</small>
        </span>
        <ClientBadge v-if="printer.isDefault" tone="success">
          {{ trans('client.devices.default') }}
        </ClientBadge>
      </button>
    </div>
  </ClientCard>
  <ClientCard class="client__form">
    <div>
      <h2 class="client__form-title">
        {{ trans('client.printers.printTestPage') }}
      </h2>
      <p class="client__card-description">
        {{ trans('client.printers.printDescription') }}
      </p>
    </div>
    <div class="client__card-actions">
      <ClientButton
        :disabled="!selectedPrinter || printersStatus !== 'ready'"
        :label="trans('client.printers.printTestPage')"
        primary
        @click="run(printTestPage)"
      />
    </div>
  </ClientCard>
</template>
