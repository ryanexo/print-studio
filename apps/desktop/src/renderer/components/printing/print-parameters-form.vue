<script setup lang="ts">
import type { PrinterInfo } from '@printstack/print-client/contracts'
import type { CheckboxProps, SelectValue } from 'tdesign-vue-next'

import {
  DEFAULT_PRINT_LIMITS,
  paperNames,
} from '@printstack/print-client/contracts'
import { computed, useId } from 'vue'

import ClientIcon from '@/renderer/components/client-icon.vue'
import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { printerState } from '@/renderer/services/job-console'
import { settingLabel } from '@/renderer/utils/print-settings-labels'

import type { PrintParameterDraft } from './print-parameters'

import {
  copiesValid,
  percentValid,
  printDeviceCapabilities,
  rangesValid,
} from './print-parameters'

/** WPS 排版风格的打印参数表单：设置设备、页面筛选、纸张和版面，不依赖打印来源或提交方式。 */
const props = defineProps<{
  copies: number | string
  disabled?: boolean
  hideMode?: boolean
  printerName: string
  printers: PrinterInfo[]
  printersStatus: 'loading' | 'ready' | 'unavailable'
  refreshing?: boolean
  showPreferences?: boolean
  values: PrintParameterDraft
}>()
const emit = defineEmits<{
  preferences: []
  refresh: []
  'update:copies': [value: number | string]
  'update:printerName': [value: string]
  'update:values': [value: PrintParameterDraft]
}>()
const id = useId()

/** 以新对象更新单个表单值，保持调用方的 v-model 语义。 */
function setValue<K extends keyof PrintParameterDraft>(
  field: K,
  value: PrintParameterDraft[K],
): void {
  emit('update:values', { ...props.values, [field]: value })
}

const printerOptions = computed(() =>
  props.printers.map((printer) => {
    const state = printerState(printer, true)
    const name = printer.displayName || printer.name
    return {
      label:
        state === 'available'
          ? name
          : `${name} · ${trans(`client.jobs.device.${state}`)}`,
      value: printer.name,
    }
  }),
)
const paperOptions = [
  { label: settingLabel('sourcePaper'), value: 'source' },
  ...paperNames.map((value) => {
    return { label: value, value }
  }),
]
const parityOptions = (['all', 'odd', 'even'] as const).map((value) => {
  return { label: settingLabel(`parityModes.${value}`), value }
})

const selectedPrinter = computed(() =>
  props.printers.find(({ name }) => name === props.printerName),
)
const capabilities = computed(() =>
  printDeviceCapabilities(selectedPrinter.value),
)
const copiesInvalid = computed(() => !copiesValid(props.copies))
const rangesStatus = computed(() =>
  props.values.rangeMode === 'ranges' &&
  !rangesValid(String(props.values.ranges ?? ''))
    ? 'error'
    : 'default',
)
const singleStatus = computed(() =>
  props.values.rangeMode === 'pages' &&
  !rangesValid(props.values.pageNumbers, 'pages')
    ? 'error'
    : 'default',
)
const percentStatus = computed(() =>
  props.values.scaling === 'custom' && !percentValid(props.values.percent)
    ? 'error'
    : 'default',
)

function changeColor(checked: CheckboxProps['checked']): void {
  setValue('color', checked ? 'grayscale' : 'colorPrint')
}
/** 更新选择项，忽略 TDesign 的清空事件。 */
function changeSelect(field: 'paperName' | 'parity', value: SelectValue): void {
  if (typeof value === 'string') {
    setValue(field, value as PrintParameterDraft[typeof field])
  }
}
</script>

<template>
  <div class="grid content-start min-w-0 gap-4">
    <slot name="prepend" />
    <section class="pp__section grid min-w-0 gap-2">
      <h3 class="m-0 text-ink text-client-body-lg font-semibold">
        {{ settingLabel('sections.device') }}
      </h3>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <label class="text-ink-dim text-client-body-md" :for="`${id}-printer`">
          {{ trans('client.printers.printer') }}
        </label>
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <div class="min-w-0 flex-1">
            <t-select
              v-input-attributes="{ id: `${id}-printer` }"
              :value="printerName"
              :disabled="disabled || printersStatus !== 'ready'"
              :options="printerOptions"
              :placeholder="trans('client.quickPrint.printer')"
              @change="
                (value: SelectValue) =>
                  emit('update:printerName', String(value ?? ''))
              "
            />
          </div>
          <t-button
            v-if="showPreferences"
            :disabled="disabled || !selectedPrinter"
            variant="outline"
            @click="emit('preferences')"
          >
            {{ trans('client.printPreview.properties') }}
          </t-button>
          <t-button
            :aria-label="trans('client.printers.refresh')"
            :disabled="disabled"
            :loading="refreshing"
            shape="square"
            size="small"
            variant="outline"
            :title="trans('client.printers.refresh')"
            @click="emit('refresh')"
          >
            <template #icon>
              <client-icon class="size-3.5" name="refresh" />
            </template>
          </t-button>
        </div>
      </div>
      <p
        v-if="printersStatus !== 'ready' || !printers.length"
        class="m-0 text-warning text-client-body-sm"
        role="status"
      >
        {{
          printersStatus === 'ready'
            ? trans('client.devices.empty')
            : trans('client.jobs.printersUnavailable')
        }}
      </p>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <label class="text-ink-dim text-client-body-md" :for="`${id}-copies`">
          {{ settingLabel('copiesLabel') }}
        </label>
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <!-- 框架为 input-number 固定了 144px 宽，不需要也不应再用包裹层约束。 -->
          <t-input-number
            v-input-attributes="{
              id: `${id}-copies`,
              'aria-invalid': copiesInvalid ? 'true' : undefined,
              'aria-describedby': copiesInvalid
                ? `${id}-copies-error`
                : undefined,
            }"
            :status="copiesInvalid ? 'error' : 'default'"
            :value="copies"
            :disabled="disabled"
            :max="DEFAULT_PRINT_LIMITS.maxCopies"
            :decimal-places="0"
            :min="1"
            @change="(value: number | string) => emit('update:copies', value)"
          />
          <t-checkbox
            :checked="values.color === 'grayscale'"
            :disabled="disabled || capabilities.color === false"
            @change="changeColor"
          >
            {{ settingLabel('grayscalePrint') }}
          </t-checkbox>
        </div>
      </div>
      <p
        v-if="copiesInvalid"
        :id="`${id}-copies-error`"
        class="m-0 text-danger text-client-body-sm"
      >
        {{
          trans('client.jobs.invalidCopies', {
            max: String(DEFAULT_PRINT_LIMITS.maxCopies),
          })
        }}
      </p>
    </section>

    <section
      class="grid min-w-0 gap-2 [&+section]:border-t [&+section]:border-edge [&+section]:border-dashed [&+section]:pt-4"
    >
      <h3 class="m-0 text-ink text-client-body-lg font-semibold">
        {{ settingLabel('sections.options') }}
      </h3>
      <div
        v-if="!hideMode"
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <span class="text-ink-dim text-client-body-md">
          {{ settingLabel('mode') }}
        </span>
        <t-radio-group
          :value="values.mode"
          :aria-label="settingLabel('mode')"
          :disabled="disabled"
          variant="default-filled"
          @change="setValue('mode', $event as PrintParameterDraft['mode'])"
        >
          <t-radio-button value="preview">
            {{ settingLabel('modes.preview') }}
          </t-radio-button>
          <t-radio-button value="silent">
            {{ settingLabel('modes.silent') }}
          </t-radio-button>
        </t-radio-group>
      </div>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <span class="text-ink-dim text-client-body-md">
          {{ settingLabel('sections.pageRange') }}
        </span>
        <t-radio-group
          :aria-label="settingLabel('rangeMode')"
          :value="values.rangeMode"
          :disabled="disabled"
          variant="default-filled"
          @change="
            setValue('rangeMode', $event as PrintParameterDraft['rangeMode'])
          "
        >
          <t-radio-button value="all">
            {{ settingLabel('rangeModes.all') }}
          </t-radio-button>
          <t-radio-button value="pages">
            {{ settingLabel('rangeModes.single') }}
          </t-radio-button>
          <t-radio-button value="ranges">
            {{ settingLabel('rangeModes.ranges') }}
          </t-radio-button>
        </t-radio-group>
        <div
          v-if="values.rangeMode === 'pages'"
          class="col-start-2 w-[min(15rem,100%)]"
        >
          <t-input
            v-input-attributes="{
              'aria-label': settingLabel('single'),
              'aria-invalid': singleStatus === 'error' ? 'true' : undefined,
              'aria-describedby':
                singleStatus === 'error' ? `${id}-single-error` : undefined,
            }"
            :status="singleStatus"
            :value="values.pageNumbers"
            :disabled="disabled"
            autocomplete="off"
            placeholder="1,3,5"
            :spell-check="false"
            @change="(value: string) => setValue('pageNumbers', value)"
          />
          <p
            v-if="singleStatus === 'error'"
            :id="`${id}-single-error`"
            class="m-0 text-danger text-client-body-sm"
          >
            {{ settingLabel('invalidSingle') }}
          </p>
        </div>
        <div
          v-else-if="values.rangeMode === 'ranges'"
          class="col-start-2 w-[min(15rem,100%)]"
        >
          <t-input
            v-input-attributes="{
              'aria-label': settingLabel('ranges'),
              'aria-invalid': rangesStatus === 'error' ? 'true' : undefined,
              'aria-describedby':
                rangesStatus === 'error' ? `${id}-ranges-error` : undefined,
            }"
            :status="rangesStatus"
            :value="values.ranges"
            :disabled="disabled"
            autocomplete="off"
            placeholder="1-5,8-10"
            :spell-check="false"
            @change="(value: string) => setValue('ranges', String(value ?? ''))"
          />
          <p
            v-if="rangesStatus === 'error'"
            :id="`${id}-ranges-error`"
            class="m-0 text-danger text-client-body-sm"
          >
            {{ settingLabel('invalidRanges') }}
          </p>
        </div>
      </div>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <label class="text-ink-dim text-client-body-md" :for="`${id}-parity`">
          {{ settingLabel('parity') }}
        </label>
        <div class="w-40 max-w-full">
          <t-select
            v-input-attributes="{ id: `${id}-parity` }"
            :value="values.parity"
            :disabled="disabled"
            :options="parityOptions"
            @change="changeSelect('parity', $event)"
          />
        </div>
      </div>
    </section>

    <section
      class="grid min-w-0 gap-2 [&+section]:border-t [&+section]:border-edge [&+section]:border-dashed [&+section]:pt-4"
    >
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <span class="text-ink-dim text-client-body-md">
          {{ settingLabel('sections.scaling') }}
        </span>
        <t-radio-group
          :aria-label="settingLabel('scaling')"
          :value="values.scaling"
          :disabled="disabled"
          variant="default-filled"
          @change="
            setValue('scaling', $event as PrintParameterDraft['scaling'])
          "
        >
          <t-radio-button value="fit">
            {{ settingLabel('scalingModes.fit') }}
          </t-radio-button>
          <t-radio-button value="actual">
            {{ settingLabel('scalingModes.actual') }}
          </t-radio-button>
          <t-radio-button value="shrink">
            {{ settingLabel('scalingModes.shrink') }}
          </t-radio-button>
          <t-radio-button value="custom">
            {{ settingLabel('scalingModes.custom') }}
          </t-radio-button>
        </t-radio-group>
        <div
          v-if="values.scaling === 'custom'"
          class="col-start-2 w-[min(15rem,100%)]"
        >
          <t-input-number
            v-input-attributes="{
              'aria-label': settingLabel('percent'),
              'aria-invalid': percentStatus === 'error' ? 'true' : undefined,
              'aria-describedby':
                percentStatus === 'error' ? `${id}-percent-error` : undefined,
            }"
            :status="percentStatus"
            :value="values.percent"
            :disabled="disabled"
            :max="200"
            :min="10"
            suffix="%"
            @change="(value: number | string) => setValue('percent', value)"
          />
          <p
            v-if="percentStatus === 'error'"
            :id="`${id}-percent-error`"
            class="m-0 text-danger text-client-body-sm"
          >
            {{ settingLabel('invalidPercent') }}
          </p>
        </div>
      </div>
    </section>

    <section
      class="grid min-w-0 gap-2 [&+section]:border-t [&+section]:border-edge [&+section]:border-dashed [&+section]:pt-4"
    >
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <span class="text-ink-dim text-client-body-md">
          {{ settingLabel('duplex') }}
        </span>
        <t-radio-group
          :value="values.duplex"
          :aria-label="settingLabel('duplex')"
          :disabled="disabled"
          variant="default-filled"
          @change="setValue('duplex', $event as PrintParameterDraft['duplex'])"
        >
          <t-radio-button value="none">
            {{ settingLabel('duplexModes.none') }}
          </t-radio-button>
          <t-radio-button
            value="long-edge"
            :disabled="capabilities.longEdge === false"
          >
            {{ settingLabel('duplexModes.long-edge') }}
          </t-radio-button>
          <t-radio-button
            value="short-edge"
            :disabled="capabilities.shortEdge === false"
          >
            {{ settingLabel('duplexModes.short-edge') }}
          </t-radio-button>
        </t-radio-group>
      </div>
    </section>

    <section
      class="grid min-w-0 gap-2 [&+section]:border-t [&+section]:border-edge [&+section]:border-dashed [&+section]:pt-4"
    >
      <h4 class="m-0 text-ink-dim text-client-body-md">
        {{ settingLabel('sections.pageSetup') }}
      </h4>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <label class="text-ink-dim text-client-body-md" :for="`${id}-paper`">
          {{ settingLabel('paper') }}
        </label>
        <t-select
          v-input-attributes="{ id: `${id}-paper` }"
          :value="values.paperName"
          :disabled="disabled"
          :options="paperOptions"
          @change="changeSelect('paperName', $event)"
        />
      </div>
      <div
        class="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2"
      >
        <span class="text-ink-dim text-client-body-md">
          {{ settingLabel('orientation') }}
        </span>
        <t-radio-group
          :value="values.orientation"
          :aria-label="settingLabel('orientation')"
          :disabled="disabled"
          variant="default-filled"
          @change="
            setValue(
              'orientation',
              $event as PrintParameterDraft['orientation'],
            )
          "
        >
          <t-radio-button value="source">
            {{ settingLabel('orientations.source') }}
          </t-radio-button>
          <t-radio-button value="portrait">
            {{ settingLabel('orientations.portrait') }}
          </t-radio-button>
          <t-radio-button value="landscape">
            {{ settingLabel('orientations.landscape') }}
          </t-radio-button>
        </t-radio-group>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 分组间的虚线分隔依赖相邻兄弟选择器，Tailwind 任意变体不支持 + 组合。 */
.pp__section + .pp__section {
  border-block-start: 1px dashed var(--color-edge);
  padding-block-start: var(--spacing-client-gutter-l);
}
</style>
