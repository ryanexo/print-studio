<script setup lang="ts">
import type { PrinterInfo } from '@printstack/print-client/contracts'
import type { SFormValues } from '@printstack/print-studio/ui'
import type { CheckboxProps, RadioValue, SelectValue } from 'tdesign-vue-next'

import {
  DEFAULT_PRINT_LIMITS,
  paperNames,
} from '@printstack/print-client/contracts'
import { computed, useId } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import ClientIcon from '@/renderer/ui/client-icon.vue'
import { vInputAttributes } from '@/renderer/ui/control-accessibility'
import { printerState } from '@/renderer/workspace/job-console'
import {
  describePrintSettings,
  settingLabel,
} from '@/renderer/workspace/print-settings-labels'

import { percentValid, rangesValid, readPrintForm } from './print-parameters'

/** WPS 排版风格的打印参数表单：左侧分组设置，右侧实时摘要生效参数。 */
const props = defineProps<{
  copies: number | string
  disabled?: boolean
  printerName: string
  printers: PrinterInfo[]
  printersStatus: 'loading' | 'ready' | 'unavailable'
  refreshing?: boolean
  templateName: string
  templatePages: number
  values: SFormValues
}>()
const emit = defineEmits<{
  refresh: []
  'update:copies': [value: number | string]
  'update:printerName': [value: string]
  'update:values': [value: SFormValues]
}>()
const id = useId()

/** 以新对象更新单个表单值，保持调用方的 v-model 语义。 */
function setValue(field: string, value: unknown): void {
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
const printerLabel = computed(
  () =>
    selectedPrinter.value?.displayName ||
    selectedPrinter.value?.name ||
    props.printerName ||
    trans('client.printers.select'),
)
const printerDeviceState = computed(() =>
  printerState(selectedPrinter.value, props.printersStatus === 'ready'),
)
const deviceTheme = computed(() => {
  switch (printerDeviceState.value) {
    case 'available': {
      return 'success'
    }
    case 'missing': {
      return 'error'
    }
    case 'unverified': {
      return 'default'
    }
    default: {
      return 'warning'
    }
  }
})

/** 当前草稿能收敛出的协议参数；无效时摘要区域改提示修正。 */
const settings = computed(() => {
  try {
    return readPrintForm(props.values)
  } catch {
    return undefined
  }
})
const parameters = computed(() =>
  settings.value ? describePrintSettings(settings.value) : [],
)
const copiesInvalid = computed(() => {
  const copies = Number(props.copies)
  return (
    !Number.isInteger(copies) ||
    copies < 1 ||
    copies > DEFAULT_PRINT_LIMITS.maxCopies
  )
})
const rangesStatus = computed(() =>
  props.values.rangeMode === 'ranges' &&
  !rangesValid(String(props.values.ranges ?? ''))
    ? 'error'
    : 'default',
)
const singleStatus = computed(() => {
  const page = Number(props.values.single)
  return props.values.rangeMode === 'single' &&
    (!Number.isSafeInteger(page) || page < 1)
    ? 'error'
    : 'default'
})
const percentStatus = computed(() =>
  props.values.scaling === 'custom' && !percentValid(props.values.percent)
    ? 'error'
    : 'default',
)

function changeColor(checked: CheckboxProps['checked']): void {
  setValue('color', checked ? 'grayscale' : 'colorPrint')
}
function changeRadio(field: string): (value: RadioValue) => void {
  return (value) => {
    setValue(field, value)
  }
}
function changeSelect(field: string): (value: SelectValue) => void {
  return (value) => {
    setValue(field, typeof value === 'string' ? value : '')
  }
}
</script>

<template>
  <div class="pp">
    <div class="pp__layout">
      <div class="pp__main">
        <slot name="prepend" />
        <section class="pp__section">
          <h4 class="pp__title">{{ settingLabel('sections.basic') }}</h4>
          <div class="pp__row">
            <label class="pp__label" :for="`${id}-printer`">
              {{ trans('client.printers.printer') }}
            </label>
            <div class="pp__field">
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
            class="pp__hint"
            role="status"
          >
            {{
              trans(
                printersStatus === 'ready'
                  ? 'client.devices.empty'
                  : 'client.jobs.printersUnavailable',
              )
            }}
          </p>
          <div class="pp__row">
            <label class="pp__label" :for="`${id}-copies`">
              {{ settingLabel('copiesLabel') }}
            </label>
            <div class="pp__field">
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
                :min="1"
                @change="
                  (value: number | string) => emit('update:copies', value)
                "
              />
              <t-checkbox
                :checked="values.color === 'grayscale'"
                :disabled="disabled"
                @change="changeColor"
              >
                {{ settingLabel('grayscalePrint') }}
              </t-checkbox>
            </div>
          </div>
          <p v-if="copiesInvalid" :id="`${id}-copies-error`" class="pp__error">
            {{
              trans('client.jobs.invalidCopies', {
                max: String(DEFAULT_PRINT_LIMITS.maxCopies),
              })
            }}
          </p>
          <div class="pp__row">
            <span class="pp__label">{{ settingLabel('mode') }}</span>
            <t-radio-group
              :value="values.mode"
              :aria-label="settingLabel('mode')"
              :disabled="disabled"
              variant="default-filled"
              @change="changeRadio('mode')"
            >
              <t-radio-button value="preview">
                {{ settingLabel('modes.preview') }}
              </t-radio-button>
              <t-radio-button value="silent">
                {{ settingLabel('modes.silent') }}
              </t-radio-button>
            </t-radio-group>
          </div>
        </section>

        <section class="pp__section">
          <h4 class="pp__title">{{ settingLabel('sections.pageRange') }}</h4>
          <t-radio-group
            class="pp__radios"
            :aria-label="settingLabel('rangeMode')"
            :value="values.rangeMode"
            :disabled="disabled"
            @change="changeRadio('rangeMode')"
          >
            <t-radio value="all">
              {{ settingLabel('rangeModes.all') }}
            </t-radio>
            <div class="pp__radio-row">
              <t-radio value="single">
                {{ settingLabel('rangeModes.single') }}
              </t-radio>
              <t-input-number
                v-if="values.rangeMode === 'single'"
                v-input-attributes="{
                  'aria-label': settingLabel('single'),
                  'aria-invalid': singleStatus === 'error' ? 'true' : undefined,
                  'aria-describedby':
                    singleStatus === 'error' ? `${id}-single-error` : undefined,
                }"
                :status="singleStatus"
                :value="values.single"
                :disabled="disabled"
                :min="1"
                @change="(value: number | string) => setValue('single', value)"
              />
            </div>
            <p
              v-if="singleStatus === 'error'"
              :id="`${id}-single-error`"
              class="pp__error"
            >
              {{ settingLabel('invalidSingle') }}
            </p>
            <div class="pp__radio-row">
              <t-radio value="ranges">
                {{ settingLabel('rangeModes.ranges') }}
              </t-radio>
              <div v-if="values.rangeMode === 'ranges'" class="w-40 max-w-full">
                <t-input
                  v-input-attributes="{
                    'aria-label': settingLabel('ranges'),
                    'aria-invalid':
                      rangesStatus === 'error' ? 'true' : undefined,
                    'aria-describedby':
                      rangesStatus === 'error'
                        ? `${id}-ranges-error`
                        : undefined,
                  }"
                  :status="rangesStatus"
                  :value="values.ranges"
                  :disabled="disabled"
                  autocomplete="off"
                  :placeholder="'1-3, 5'"
                  :spell-check="false"
                  @change="
                    (value: string) => setValue('ranges', String(value ?? ''))
                  "
                />
              </div>
            </div>
            <p
              v-if="rangesStatus === 'error'"
              :id="`${id}-ranges-error`"
              class="pp__error"
            >
              {{ settingLabel('invalidRanges') }}
            </p>
          </t-radio-group>
          <div class="pp__row pp__row--sub">
            <label class="pp__label" :for="`${id}-parity`">
              {{ settingLabel('parity') }}
            </label>
            <div class="w-40 max-w-full">
              <t-select
                v-input-attributes="{ id: `${id}-parity` }"
                :value="values.parity"
                :disabled="disabled"
                :options="parityOptions"
                @change="changeSelect('parity')"
              />
            </div>
          </div>
        </section>

        <section class="pp__section">
          <h4 class="pp__title">{{ settingLabel('sections.scaling') }}</h4>
          <t-radio-group
            class="pp__radios"
            :aria-label="settingLabel('scaling')"
            :value="values.scaling"
            :disabled="disabled"
            @change="changeRadio('scaling')"
          >
            <t-radio value="fit">
              {{ settingLabel('scalingModes.fit') }}
            </t-radio>
            <t-radio value="actual">
              {{ settingLabel('scalingModes.actual') }}
            </t-radio>
            <t-radio value="shrink">
              {{ settingLabel('scalingModes.shrink') }}
            </t-radio>
            <div class="pp__radio-row">
              <t-radio value="custom">
                {{ settingLabel('scalingModes.custom') }}
              </t-radio>
              <t-input-number
                v-if="values.scaling === 'custom'"
                v-input-attributes="{
                  'aria-label': settingLabel('percent'),
                  'aria-invalid':
                    percentStatus === 'error' ? 'true' : undefined,
                  'aria-describedby':
                    percentStatus === 'error'
                      ? `${id}-percent-error`
                      : undefined,
                }"
                :status="percentStatus"
                :value="values.percent"
                :disabled="disabled"
                :max="200"
                :min="10"
                suffix="%"
                @change="(value: number | string) => setValue('percent', value)"
              />
            </div>
            <p
              v-if="percentStatus === 'error'"
              :id="`${id}-percent-error`"
              class="pp__error"
            >
              {{ settingLabel('invalidPercent') }}
            </p>
          </t-radio-group>
          <div class="pp__row pp__row--sub">
            <span class="pp__label">{{ settingLabel('duplex') }}</span>
            <t-radio-group
              :value="values.duplex"
              :aria-label="settingLabel('duplex')"
              :disabled="disabled"
              variant="default-filled"
              @change="changeRadio('duplex')"
            >
              <t-radio-button value="none">
                {{ settingLabel('duplexModes.none') }}
              </t-radio-button>
              <t-radio-button value="long-edge">
                {{ settingLabel('duplexModes.long-edge') }}
              </t-radio-button>
              <t-radio-button value="short-edge">
                {{ settingLabel('duplexModes.short-edge') }}
              </t-radio-button>
            </t-radio-group>
          </div>
        </section>

        <section class="pp__section">
          <h4 class="pp__title">{{ settingLabel('sections.pageSetup') }}</h4>
          <div class="pp__row">
            <label class="pp__label" :for="`${id}-paper`">
              {{ settingLabel('paper') }}
            </label>
            <t-select
              v-input-attributes="{ id: `${id}-paper` }"
              :value="values.paperName"
              :disabled="disabled"
              :options="paperOptions"
              @change="changeSelect('paperName')"
            />
          </div>
          <div class="pp__row">
            <span class="pp__label">{{ settingLabel('orientation') }}</span>
            <t-radio-group
              :value="values.orientation"
              :aria-label="settingLabel('orientation')"
              :disabled="disabled"
              variant="default-filled"
              @change="changeRadio('orientation')"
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

      <aside class="pp__aside">
        <h4 class="pp__title">{{ settingLabel('sections.content') }}</h4>
        <div class="pp__doc">
          <span aria-hidden="true" class="pp__doc-badge">
            <client-icon class="size-5" name="document" />
          </span>
          <div class="min-w-0">
            <p class="pp__doc-name" :title="templateName">
              {{ templateName }}
            </p>
            <p class="pp__doc-meta">
              {{
                trans('client.printParameters.pagesLabel', {
                  pages: String(templatePages),
                })
              }}
            </p>
          </div>
        </div>
        <div class="pp__target">
          <span class="pp__target-label">
            {{ trans('client.printParameters.targetPrinter') }}
          </span>
          <div class="pp__target-value">
            <span class="min-w-0 truncate" :title="printerLabel">
              {{ printerLabel }}
            </span>
            <t-tag size="small" :theme="deviceTheme" variant="light">
              {{ trans(`client.jobs.device.${printerDeviceState}`) }}
            </t-tag>
          </div>
        </div>
        <dl v-if="parameters.length" class="pp__params">
          <div>
            <dt>{{ settingLabel('copiesLabel') }}</dt>
            <dd>{{ copies }}</dd>
          </div>
          <div v-for="parameter in parameters" :key="parameter.label">
            <dt>{{ parameter.label }}</dt>
            <dd :title="parameter.value">{{ parameter.value }}</dd>
          </div>
        </dl>
        <t-alert
          v-else
          class="pp__invalid"
          role="alert"
          theme="warning"
          :message="settingLabel('invalid')"
        />
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* .pp 只承担容器查询；实际分栏布局由内层 .pp__layout 承担。 */
.pp {
  container: pp / inline-size;
  min-inline-size: 0;
}

.pp__layout {
  display: grid;
  gap: var(--td-comp-margin-l);
  min-inline-size: 0;
}

@container pp (min-width: 34rem) {
  .pp__layout {
    grid-template-columns: minmax(0, 1fr) 15rem;
  }
}

.pp__main {
  align-content: start;
  display: grid;
  min-inline-size: 0;
  gap: var(--td-comp-margin-l);
}

/* 分组沿用 WPS 的节奏：标题加粗，组间以细虚线分隔。 */
.pp__section {
  display: grid;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
}

.pp__section + .pp__section {
  border-block-start: 1px dashed var(--td-border-level-1-color);
  padding-block-start: var(--td-comp-margin-l);
}

.pp__title {
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-body-large);
  font-weight: 600;
  margin: 0;
}

.pp__row {
  align-items: center;
  display: grid;
  gap: var(--td-comp-margin-s);
  grid-template-columns: 4.5rem minmax(0, 1fr);
  min-inline-size: 0;
}

.pp__label {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-medium);
}

.pp__field {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
}

.pp__hint {
  color: var(--td-warning-color);
  font-size: var(--td-font-size-body-small);
  margin: 0;
}

.pp__error {
  color: var(--td-error-color);
  font-size: var(--td-font-size-body-small);
  margin: 0;
}

.pp__radios {
  display: grid;
  gap: var(--td-comp-margin-xs);
}

.pp__radio-row {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s);
  min-block-size: 2rem;
}

/* 摘要面板对应 WPS 的预览列：文档信息、目标设备与实时生效参数；弹层滚动时保持可见。 */
.pp__aside {
  align-content: start;
  align-self: start;
  display: grid;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
  padding: var(--td-comp-margin-m);
  background: var(--td-bg-color-secondarycontainer);
  border: 1px solid var(--td-border-level-1-color);
  border-radius: var(--td-radius-medium);
  position: sticky;
  top: 0;
}

.pp__doc {
  align-items: center;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-border-level-2-color);
  border-radius: var(--td-radius-default);
  display: flex;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
  padding: var(--td-comp-paddingTB-m);
}

.pp__doc-badge {
  background: var(--td-brand-color-light);
  border-radius: var(--td-radius-default);
  color: var(--td-brand-color);
  display: grid;
  flex: none;
  place-items: center;
  inline-size: 2.25rem;
  block-size: 2.25rem;
}

.pp__doc-name {
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-body-medium);
  font-weight: 500;
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pp__doc-meta {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
  margin-block-start: 2px;
}

.pp__target {
  display: grid;
  gap: 2px;
  min-inline-size: 0;
}

.pp__target-label {
  color: var(--td-text-color-placeholder);
  font-size: var(--td-font-size-body-small);
}

.pp__target-value {
  align-items: center;
  color: var(--td-text-color-primary);
  display: flex;
  font-size: var(--td-font-size-body-medium);
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
}

.pp__params {
  display: grid;
  margin: 0;
}

.pp__params > div {
  align-items: center;
  display: flex;
  font-size: var(--td-font-size-body-small);
  gap: var(--td-comp-margin-s);
  justify-content: space-between;
  min-block-size: 1.75rem;
  min-inline-size: 0;
}

.pp__params > div + div {
  border-block-start: 1px dashed var(--td-border-level-1-color);
}

.pp__params dt {
  color: var(--td-text-color-secondary);
  flex: none;
}

.pp__params dd {
  color: var(--td-text-color-primary);
  margin: 0;
  min-inline-size: 0;
  overflow: hidden;
  text-align: end;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pp__invalid {
  grid-auto-rows: min-content;
}
</style>
