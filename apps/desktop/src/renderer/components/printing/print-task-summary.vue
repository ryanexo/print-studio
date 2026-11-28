<script setup lang="ts">
import type {
  PrinterInfo,
  PrintSettings,
} from '@printstack/print-client/contracts'

import { computed } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import { printerState } from '@/renderer/services/job-console'
import {
  describePrintSettings,
  settingLabel,
} from '@/renderer/utils/print-settings-labels'

/** 打印设置和预览共用的任务信息及参数摘要。 */
const props = defineProps<{
  actualPages?: boolean
  copies: number | string
  format: string
  invalid?: boolean
  name: string
  pages?: number
  printer?: PrinterInfo
  printerName: string
  settings?: PrintSettings
  verified: boolean
}>()
const device = computed(() => printerState(props.printer, props.verified))
const parameters = computed(() =>
  props.settings ? describePrintSettings(props.settings) : [],
)
const printerLabel = computed(
  () =>
    props.printer?.displayName ||
    props.printerName ||
    trans('client.printParameters.noPrinter'),
)
</script>

<template>
  <div class="grid min-w-0 gap-2">
    <aside
      class="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-md border border-edge bg-panel-2 p-3"
      :aria-label="settingLabel('summary')"
    >
      <section class="print-summary__group">
        <h3 class="m-0 mb-2 text-client-body-lg font-semibold">
          {{ settingLabel('task') }}
        </h3>
        <dl class="m-0 grid grid-cols-[minmax(0,1fr)] gap-1">
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">
              {{ settingLabel('fileName') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
              :title="name"
            >
              {{ name }}
            </dd>
          </div>
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">{{ settingLabel('format') }}</dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
            >
              {{ format }}
            </dd>
          </div>
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">
              {{ settingLabel(actualPages ? 'actualPages' : 'sourcePages') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
            >
              {{ pages ?? '—' }}
            </dd>
          </div>
        </dl>
      </section>
      <section class="print-summary__group">
        <h3 class="m-0 mb-2 text-client-body-lg font-semibold">
          {{ settingLabel('summary') }}
        </h3>
        <dl class="m-0 grid grid-cols-[minmax(0,1fr)] gap-1">
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">
              {{ settingLabel('targetPrinter') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
              :title="printerLabel"
            >
              {{ printerLabel }}
            </dd>
          </div>
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">
              {{ settingLabel('deviceStatus') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
              :class="{ 'text-client-warning': device !== 'available' }"
            >
              {{ trans(`client.jobs.device.${device}`) }}
            </dd>
          </div>
          <div class="flex justify-between gap-2 text-client-body-sm">
            <dt class="flex-none text-ink-dim">
              {{ settingLabel('copiesLabel') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
            >
              {{ copies }}
            </dd>
          </div>
          <div
            v-for="parameter in parameters"
            :key="parameter.label"
            class="flex justify-between gap-2 text-client-body-sm"
          >
            <dt class="flex-none text-ink-dim">{{ parameter.label }}</dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end text-ellipsis whitespace-nowrap"
              :title="parameter.value"
            >
              {{ parameter.value }}
            </dd>
          </div>
        </dl>
      </section>
    </aside>
    <div v-if="invalid || $slots.default" class="grid gap-2">
      <t-alert
        v-if="invalid"
        theme="error"
        :message="settingLabel('invalid')"
      />
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* 摘要分组的实线分隔依赖相邻兄弟选择器，Tailwind 任意变体不支持 + 组合。 */
.print-summary__group + .print-summary__group {
  border-block-start: 1px solid var(--color-edge);
  padding-block-start: var(--spacing-client-gutter-m);
}
</style>
