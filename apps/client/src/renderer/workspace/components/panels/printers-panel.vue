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
  printers,
  printersStatus,
  printTestPage,
  refreshPrinters,
  run,
  selectedPrinter,
  viewLogs,
  viewPrinterJobs,
} = props.workspace
const currentPrinter = computed(() =>
  printers.value.find((printer) => printer.name === selectedPrinter.value),
)
</script>

<template>
  <client-card class="min-h-[340px] pt-1 pr-5 pb-3">
    <client-heading
      :description="trans('client.devices.description')"
      :title="trans('client.devices.title')"
    >
      <client-button
        :label="trans('client.printers.refresh')"
        @click="run(() => refreshPrinters(true))"
      />
    </client-heading>
    <p
      v-if="printersStatus === 'loading'"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.devices.loading') }}
    </p>
    <p
      v-else-if="printersStatus === 'unavailable'"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.overview.printersUnavailable') }}
    </p>
    <p
      v-else-if="!printers.length"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.devices.empty') }}
    </p>
    <div v-else class="mt-4.5 grid gap-0.5">
      <button
        v-for="printer in printers"
        :key="printer.name"
        :aria-pressed="printer.name === selectedPrinter"
        :data-search-value="printer.name"
        class="client__device flex min-h-[54px] items-center justify-between gap-3 rounded-client-control border border-transparent bg-panel px-3 py-2.5 text-left text-ink hover:bg-accent-subtle focus:outline focus:outline-1 focus:outline-focus-border focus:-outline-offset-1 aria-pressed:bg-accent-subtle"
        type="button"
        data-search-kind="printer"
        @click="selectedPrinter = printer.name"
      >
        <span class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
          <strong>{{ printer.displayName || printer.name }}</strong>
          <small class="text-ink-muted">
            {{ printer.description || printer.name }}
          </small>
        </span>
        <client-badge v-if="printer.isDefault" tone="success">
          {{ trans('client.devices.default') }}
        </client-badge>
      </button>
    </div>
  </client-card>
  <client-card
    class="grid min-h-[340px] max-w-[720px] gap-4 border-l border-edge pt-1 pr-5 pb-3 pl-5 [@media(max-width:800px)]:border-t [@media(max-width:800px)]:border-l-0 [@media(max-width:800px)]:pl-0"
  >
    <div>
      <h2 class="m-0 text-[14px] font-semibold">
        {{ trans('client.printers.selectedPrinter') }}
      </h2>
      <p class="mt-2.5 mb-0 text-[16px] font-[650]">
        {{
          currentPrinter?.displayName ||
          currentPrinter?.name ||
          trans('client.printers.select')
        }}
      </p>
      <p class="m-0 text-[12px] text-ink-muted">
        {{ trans('client.printers.printDescription') }}
      </p>
      <details
        v-if="Object.keys(currentPrinter?.options ?? {}).length"
        class="mt-3 text-[12px]"
      >
        <summary>{{ trans('client.printers.capabilities') }}</summary>
        <dl class="grid grid-cols-2 gap-1 [overflow-wrap:anywhere]">
          <template v-for="(value, key) in currentPrinter?.options" :key="key">
            <dt>{{ key }}</dt>
            <dd class="m-0 text-ink-muted">{{ value }}</dd>
          </template>
        </dl>
      </details>
    </div>
    <div class="flex flex-wrap gap-2">
      <client-button
        :disabled="!selectedPrinter || printersStatus !== 'ready'"
        :label="trans('client.printers.printTestPage')"
        primary
        @click="run(printTestPage)"
      />
    </div>
    <template v-if="currentPrinter && printersStatus === 'ready'">
      <client-hint>{{ trans('client.printers.deviceStatus') }}</client-hint>
      <div class="flex flex-wrap gap-2">
        <client-button
          :label="trans('client.printers.relatedJobs')"
          @click="run(() => viewPrinterJobs(selectedPrinter))"
        />
        <client-button
          :label="trans('client.logs.title')"
          @click="run(() => viewLogs(selectedPrinter))"
        />
      </div>
    </template>
  </client-card>
</template>
