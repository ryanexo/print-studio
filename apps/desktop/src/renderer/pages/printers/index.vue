<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'

import {
  ButtonGroup,
  ClientBadge,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { printDeviceCapabilities } from '@/renderer/components/printing/print-parameters'
import { trans } from '@/renderer/locales/runtime'
import { printerState } from '@/renderer/services/job-console'

const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'printers'
    | 'printerSettings'
    | 'printerSettingsPending'
    | 'printersStatus'
    | 'printTestPage'
    | 'refreshPrinters'
    | 'run'
    | 'savePrinterSettings'
    | 'selectedPrinter'
    | 'viewLogs'
    | 'viewPrinterJobs'
  >
}>()
const {
  printers,
  printerSettings,
  printerSettingsPending,
  printersStatus,
  printTestPage,
  refreshPrinters,
  run,
  savePrinterSettings,
  selectedPrinter,
  viewLogs,
  viewPrinterJobs,
} = props.workspace
const refreshing = ref(false)
const submitting = ref(false)
const devices = computed(() =>
  printers.value.map((printer) => {
    return {
      printer,
      state: printerState(printer, printersStatus.value === 'ready'),
    }
  }),
)
const current = computed(() =>
  devices.value.find(({ printer }) => printer.name === selectedPrinter.value),
)
const defaultMissing = computed(
  () =>
    printersStatus.value === 'ready' &&
    printerSettings.value?.defaultPrinter &&
    !printers.value.some(
      ({ name }) => name === printerSettings.value?.defaultPrinter,
    ),
)
const initialDevice = computed(() => {
  if (printersStatus.value !== 'ready' || !printers.value.length) {
    return undefined
  }
  return (
    printers.value.find(
      ({ name }) => name === printerSettings.value?.defaultPrinter,
    ) ?? printers.value[0]
  )
})
// 首次展示时定位设备。刷新移除当前队列后，由用户重新选择测试打印的目标。
let initialized = false
watch(
  initialDevice,
  (printer) => {
    if (!initialized && printer) {
      initialized = true
      if (!selectedPrinter.value) {
        selectedPrinter.value = printer.name
      }
    }
  },
  { immediate: true },
)
const capabilitySummary = computed(() => {
  const { color, longEdge, shortEdge } = printDeviceCapabilities(
    current.value?.printer,
  )
  const labels = []
  if (color !== undefined) {
    labels.push(
      trans(color ? 'client.devices.color' : 'client.devices.monochrome'),
    )
  }
  if (longEdge || shortEdge) {
    labels.push(trans('client.devices.duplex'))
  } else if (longEdge === false && shortEdge === false) {
    labels.push(trans('client.devices.simplex'))
  }
  return labels.join(' · ') || trans('client.devices.notReported')
})

/** 刷新系统队列，并在读取期间保留列表与选择。 */
async function refreshDevices(): Promise<void> {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    await run(() => refreshPrinters(true))
  } finally {
    refreshing.value = false
  }
}

/** 在测试页进入队列前避免重复提交。 */
async function testDevice(): Promise<void> {
  if (submitting.value || !current.value || printersStatus.value !== 'ready') {
    return
  }
  submitting.value = true
  try {
    await run(printTestPage)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <client-card variant="panel" class="col-span-full overflow-hidden">
    <div
      class="flex items-center justify-between gap-3 border-b border-edge px-5 py-4"
    >
      <div class="flex items-center gap-2">
        <client-heading :title="trans('client.devices.title')" />
        <client-badge v-if="printersStatus === 'ready'">
          {{ printers.length }}
        </client-badge>
      </div>
      <t-button
        theme="default"
        variant="outline"
        :loading="refreshing"
        @click="refreshDevices"
      >
        <template #icon><client-icon name="refresh" class="size-4" /></template>
        {{ trans('client.printers.refresh') }}
      </t-button>
    </div>
    <t-alert
      v-if="defaultMissing"
      theme="warning"
      :message="
        trans('client.devices.defaultUnavailable', {
          name: printerSettings?.defaultPrinter ?? '',
        })
      "
    />
    <client-hint v-if="printersStatus === 'loading'" empty>
      {{ trans('client.devices.loading') }}
    </client-hint>
    <client-hint v-else-if="printersStatus === 'unavailable'" empty>
      {{ trans('client.overview.printersUnavailable') }}
    </client-hint>
    <client-hint v-else-if="!devices.length" empty>
      {{ trans('client.devices.empty') }}
    </client-hint>
    <div
      v-else
      class="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] max-[800px]:grid-cols-1"
    >
      <div
        class="flex min-w-0 flex-col gap-1 border-r border-edge p-2.5 max-[800px]:border-r-0 max-[800px]:border-b"
      >
        <button
          v-for="{ printer, state } in devices"
          :key="printer.name"
          type="button"
          class="client__device flex min-w-0 items-center gap-2.5 rounded-client-control border-0 bg-panel px-3 py-3 text-left text-ink focus-visible:outline focus-visible:outline-focus-border aria-pressed:bg-panel-3 aria-[pressed=false]:hover:bg-panel-2"
          :aria-pressed="printer.name === selectedPrinter"
          data-search-kind="printer"
          :data-search-value="printer.name"
          @click="selectedPrinter = printer.name"
        >
          <span
            class="grid size-8 shrink-0 place-items-center rounded-client-control border border-edge bg-panel text-ink"
          >
            <client-icon name="print" class="size-4" />
          </span>
          <span class="grid min-w-0 flex-1 gap-1 [overflow-wrap:anywhere]">
            <strong>{{ printer.displayName || printer.name }}</strong>
            <span
              class="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted"
            >
              <span v-if="state !== 'available'" class="text-warning">
                {{ trans(`client.jobs.device.${state}`) }}
              </span>
              <span
                v-else-if="
                  printer.description || printer.name !== printer.displayName
                "
              >
                {{ printer.description || printer.name }}
              </span>
            </span>
          </span>
          <client-badge
            v-if="printer.name === printerSettings?.defaultPrinter"
            tone="accent"
          >
            {{ trans('client.devices.default') }}
          </client-badge>
          <client-icon
            name="check"
            class="size-4 shrink-0 text-ink"
            :class="{ invisible: printer.name !== selectedPrinter }"
          />
        </button>
      </div>
      <section
        v-if="current"
        :key="current.printer.name"
        class="min-w-0 p-5"
        aria-labelledby="printer-detail-title"
      >
        <div class="flex items-center gap-3">
          <span
            class="grid size-11 shrink-0 place-items-center rounded-client-panel border border-edge bg-panel-2 text-ink"
          >
            <client-icon name="print" class="size-6" />
          </span>
          <div class="min-w-0">
            <small class="text-ink-muted">
              {{ trans('client.printers.selectedPrinter') }}
            </small>
            <h2
              id="printer-detail-title"
              class="m-0 text-lg font-semibold [overflow-wrap:anywhere]"
            >
              {{ current.printer.displayName || current.printer.name }}
            </h2>
          </div>
        </div>
        <dl
          class="my-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 border-y border-edge py-4"
        >
          <dt class="text-ink-muted">
            {{ trans('client.devices.queueName') }}
          </dt>
          <dd class="m-0 font-mono [overflow-wrap:anywhere]">
            {{ current.printer.name }}
          </dd>
          <dt class="text-ink-muted">
            {{ trans('client.devices.queueState') }}
          </dt>
          <dd
            class="m-0"
            :class="{ 'text-warning': current.state !== 'available' }"
          >
            {{ trans(`client.jobs.device.${current.state}`) }}
          </dd>
          <dt class="text-ink-muted">
            {{ trans('client.printers.capabilities') }}
          </dt>
          <dd class="m-0">{{ capabilitySummary }}</dd>
        </dl>
        <t-alert
          v-if="
            current.state === 'paper' ||
            current.state === 'offline' ||
            current.state === 'attention'
          "
          class="mb-3"
          theme="warning"
          :message="trans(`client.devices.help.${current.state}`)"
        />
        <div class="flex flex-wrap gap-2">
          <t-button
            theme="default"
            variant="outline"
            :loading="submitting"
            @click="testDevice"
          >
            <template #icon>
              <client-icon name="document" class="size-4" />
            </template>
            {{ trans('client.printers.printTestPage') }}
          </t-button>
          <t-button
            theme="primary"
            :loading="printerSettingsPending"
            :disabled="
              !printerSettings ||
              selectedPrinter === printerSettings.defaultPrinter
            "
            @click="
              run(() =>
                savePrinterSettings({
                  kind: 'defaultPrinter',
                  value: selectedPrinter,
                }),
              )
            "
          >
            {{
              trans(
                selectedPrinter === printerSettings?.defaultPrinter
                  ? 'client.devices.isDefault'
                  : 'client.devices.setDefault',
              )
            }}
          </t-button>
        </div>
        <h3 class="mt-5 mb-1 text-sm font-semibold">
          {{ trans('client.devices.troubleshoot') }}
        </h3>
        <button-group
          :actions="[
            {
              id: 'printer-related-jobs',
              onClick: () => run(() => viewPrinterJobs(selectedPrinter)),
              text: trans('client.printers.relatedJobs'),
              theme: 'default',
              variant: 'outline',
            },
            {
              id: 'printer-logs',
              onClick: () => run(() => viewLogs({ search: selectedPrinter })),
              text: trans('client.devices.diagnosticLogs'),
              theme: 'default',
              variant: 'outline',
            },
          ]"
        />
        <details
          v-if="Object.keys(current.printer.options ?? {}).length"
          class="mt-4 text-xs text-ink-muted"
        >
          <summary>{{ trans('client.devices.driverOptions') }}</summary>
          <dl class="grid grid-cols-2 gap-2 [overflow-wrap:anywhere]">
            <template
              v-for="(value, key) in current.printer.options"
              :key="key"
            >
              <dt>{{ key }}</dt>
              <dd class="m-0">{{ value }}</dd>
            </template>
          </dl>
        </details>
      </section>
      <client-hint v-else empty>
        {{ trans('client.printers.select') }}
      </client-hint>
    </div>
  </client-card>
</template>
