<script setup lang="ts">
import { DEFAULT_PRINT_LIMITS } from '@printstack/print-protocol'
import { computed, ref, watch } from 'vue'

import type {
  DesktopJob,
  JobAction,
  JobOverrides,
  PrinterInfo,
} from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import ClientIcon from '@/renderer/ui/client-icon.vue'

import {
  canActOnJob,
  isListedPrinter,
  isResubmitAction,
  jobActions,
  jobCategory,
  jobOverviewState,
  jobState,
  jobStatusTheme,
  printerState,
} from '../../job-console'

/** 显示任务快照、执行记录和重新提交表单。 */
const props = defineProps<{
  busy: boolean
  duration: string
  job: DesktopJob | undefined
  printers: PrinterInfo[]
  printersReady: boolean
  stale: boolean
  title: string
}>()
const emit = defineEmits<{
  action: [action: JobAction, job: DesktopJob, overrides?: JobOverrides]
  close: []
  navigate: [target: 'logs' | 'printers']
  refreshPrinters: []
}>()
const copies = ref<number | string>('')
const destination = ref('')
const destinationTouched = ref(false)
const printer = computed(() =>
  props.printers.find(({ name }) => name === props.job?.printerName),
)
const device = computed(() => printerState(printer.value, props.printersReady))
const validDestination = computed(() =>
  isListedPrinter(destination.value, props.printers, props.printersReady),
)
const validCopies = computed(
  () =>
    typeof copies.value === 'number' &&
    Number.isInteger(copies.value) &&
    copies.value >= 1 &&
    copies.value <= DEFAULT_PRINT_LIMITS.maxCopies,
)
const availableActions = computed(() => {
  const job = props.job
  return job ? jobActions.filter((action) => canActOnJob(job, action)) : []
})
const problem = computed(
  () =>
    props.job &&
    (jobCategory(props.job) === 'issues' || props.job.warnings.length > 0),
)
const diagnosisHint = computed(() => {
  if (props.job?.status === 'unknown') {
    return 'unknownHint'
  }
  return device.value === 'missing' ? 'missingPrinterHint' : 'diagnosisHint'
})

watch(
  () => props.job?.id,
  () => {
    const job = props.job
    if (job) {
      copies.value = job.copies ?? 1
      destination.value = ''
      destinationTouched.value = false
    }
  },
  { immediate: true },
)
watch(
  [() => props.job?.id, () => props.printers, () => props.printersReady],
  () => {
    if (!destinationTouched.value && props.job) {
      destination.value = isListedPrinter(
        props.job.printerName,
        props.printers,
        props.printersReady,
      )
        ? props.job.printerName
        : ''
    }
  },
  { immediate: true },
)

/** 查找任务页文案。 */
function label(key: string, values?: Record<string, string>): string {
  return trans(`client.jobs.${key}`, values)
}

/** 格式化完整时间用于详情。 */
function date(value: number): string {
  return new Date(value).toLocaleString()
}

/** 使用经过校验的参数重新提交，其他操作不带参数。 */
function apply(action: JobAction, job: DesktopJob): void {
  if (isResubmitAction(action)) {
    if (validCopies.value && validDestination.value) {
      emit('action', action, job, {
        copies: Number(copies.value),
        printerName: destination.value,
      })
    }
    return
  }
  emit('action', action, job)
}
</script>

<template>
  <t-drawer
    drawer-class-name="job-details-drawer"
    :visible="Boolean(job)"
    :footer="availableActions.length > 0"
    :close-btn="false"
    size="min(440px, 100vw)"
    role="dialog"
    aria-modal="true"
    aria-labelledby="job-details-title"
    close-on-esc-keydown
    destroy-on-close
    @close="emit('close')"
  >
    <template #header>
      <div class="flex w-full min-w-0 items-start justify-between gap-3">
        <h2
          id="job-details-title"
          class="job-details-drawer__title m-0 min-w-0 flex-1 text-lg font-semibold"
          :title="title"
        >
          {{ title }}
        </h2>
        <t-button
          class="shrink-0"
          shape="square"
          variant="text"
          :aria-label="label('close')"
          @click="emit('close')"
        >
          <client-icon name="close" class="size-4" />
        </t-button>
      </div>
    </template>

    <div v-if="job" class="job-drawer grid min-w-0 gap-5 text-sm">
      <t-card>
        <div class="grid gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <t-tag size="small" variant="light" :theme="jobStatusTheme(job)">
              {{ label(`overviewStatus.${jobOverviewState(job)}`) }}
            </t-tag>
            <span
              v-if="job.paused || job.status === 'submitted'"
              class="text-ink-dim"
            >
              {{ label(`status.${jobState(job)}`) }}
            </span>
            <span v-if="job.cancelPending" class="text-ink-dim">
              {{ label('status.cancelPending') }}
            </span>
            <span class="tabular-nums text-ink-dim">
              {{ label('duration') }} · {{ duration }}
            </span>
          </div>
          <div
            class="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]"
          >
            <client-icon name="print" class="size-4 shrink-0 text-ink-muted" />
            <strong>{{ printer?.displayName || job.printerName }}</strong>
            <span class="text-ink-dim">{{ label(`device.${device}`) }}</span>
          </div>
          <p v-if="job.status === 'submitted'" class="m-0 text-ink-dim">
            {{ label('submittedNote') }}
          </p>
        </div>
      </t-card>
      <t-alert v-if="stale" theme="warning" :message="label('stale')" />
      <t-alert
        v-if="problem || !['available', 'unverified'].includes(device)"
        :theme="jobCategory(job) === 'issues' ? 'error' : 'warning'"
        :title="label('diagnosis')"
      >
        <template #message>
          <div class="grid gap-1.5 [overflow-wrap:anywhere]">
            <p v-if="job.error" class="m-0">{{ job.error }}</p>
            <ul v-if="job.warnings.length" class="m-0 grid gap-1 pl-4">
              <li v-for="(warning, index) in job.warnings" :key="index">
                {{ warning }}
              </li>
            </ul>
            <span>
              {{ label(diagnosisHint) }}
            </span>
            <div class="flex flex-wrap gap-1">
              <t-button variant="text" @click="emit('navigate', 'printers')">
                {{ label('checkPrinters') }}
              </t-button>
              <t-button variant="text" @click="emit('navigate', 'logs')">
                {{ label('openLogs') }}
              </t-button>
            </div>
          </div>
        </template>
      </t-alert>
      <t-descriptions
        :title="label('jobInfo')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('id')">
          <span class="font-mono">{{ job.id }}</span>
        </t-descriptions-item>
        <t-descriptions-item :label="label('source')">
          {{ job.source }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('created')">
          {{ date(job.createdAt) }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('updated')">
          {{ date(job.updatedAt) }}
        </t-descriptions-item>
        <t-descriptions-item
          v-if="job.previousJobId"
          :label="label('previousJob')"
        >
          <span class="font-mono">{{ job.previousJobId }}</span>
        </t-descriptions-item>
      </t-descriptions>
      <t-descriptions
        :title="label('contentInfo')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('contentName')">
          {{ job.name || '—' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('format')">
          {{ job.format ? label(`formats.${job.format}`) : '—' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('pages')">
          {{ job.pages ?? '—' }}
        </t-descriptions-item>
      </t-descriptions>
      <t-descriptions
        :title="label('printSettings')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('printer')">
          {{ job.printerName }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('copies')">
          {{ job.copies ?? '—' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('paper')">
          {{ job.options?.paperName ?? '—' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('duplex')">
          {{
            job.options?.duplex
              ? label(`duplexModes.${job.options.duplex}`)
              : '—'
          }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('scale')">
          {{ job.options?.scaleFactor ? `${job.options.scaleFactor}%` : '—' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('ranges')">
          {{
            job.options?.pageRanges
              ?.map(({ from, to }) => `${from}–${to}`)
              .join(', ') || '—'
          }}
        </t-descriptions-item>
      </t-descriptions>
      <section
        v-if="jobCategory(job) !== 'active'"
        class="job-drawer__section min-w-0"
      >
        <h3 class="job-drawer__section-title">{{ label('resubmit') }}</h3>
        <div
          v-if="job.canReprint"
          class="job-drawer__resubmit grid min-w-0 gap-2"
        >
          <label class="grid min-w-0 content-start gap-1">
            {{ label('printer') }}
            <t-select
              v-model="destination"
              :disabled="busy || !printersReady"
              :status="printersReady && !validDestination ? 'error' : 'default'"
              :input-props="{ placeholder: label('choosePrinter') }"
              :aria-describedby="
                !printersReady || !validDestination
                  ? 'job-printer-hint'
                  : undefined
              "
              :aria-invalid="printersReady && !validDestination"
              @change="destinationTouched = true"
            >
              <t-option
                v-if="
                  destination &&
                  !printers.some((entry) => entry.name === destination)
                "
                :value="destination"
                :label="destination"
                disabled
              />
              <t-option
                v-for="entry in printers"
                :key="entry.name"
                :value="entry.name"
                :label="entry.displayName || entry.name"
              />
            </t-select>
          </label>
          <label class="grid min-w-0 content-start gap-1">
            {{ label('copies') }}
            <t-input-number
              v-model="copies"
              class="!w-full"
              theme="normal"
              :input-props="{ name: 'job-copies' }"
              :min="1"
              :max="DEFAULT_PRINT_LIMITS.maxCopies"
              :step="1"
              allow-input-over-limit
              :disabled="busy"
              :status="validCopies ? 'default' : 'error'"
              :aria-invalid="!validCopies"
              :aria-describedby="validCopies ? undefined : 'job-copies-error'"
            />
          </label>
          <p
            v-if="printersReady && !validDestination"
            id="job-printer-hint"
            class="col-span-full m-0 text-danger"
          >
            {{
              label(
                printers.length
                  ? 'chooseAvailablePrinter'
                  : 'noAvailablePrinters',
              )
            }}
          </p>
          <div
            v-else-if="!printersReady"
            id="job-printer-hint"
            class="col-span-full flex flex-wrap items-center gap-2 text-ink-dim"
          >
            <span>{{ label('printersUnverified') }}</span>
            <t-button
              variant="text"
              :disabled="busy"
              @click="emit('refreshPrinters')"
            >
              {{ label('refreshPrinters') }}
            </t-button>
          </div>
          <p
            v-if="!validCopies"
            id="job-copies-error"
            class="col-span-full m-0 text-danger"
          >
            {{
              label('invalidCopies', {
                max: String(DEFAULT_PRINT_LIMITS.maxCopies),
              })
            }}
          </p>
        </div>
        <p v-else class="m-0 text-ink-dim">{{ label('contentUnavailable') }}</p>
      </section>
      <section class="job-drawer__section min-w-0">
        <h3 class="job-drawer__section-title">{{ label('timeline') }}</h3>
        <t-timeline
          class="job-drawer__timeline"
          theme="dot"
          mode="same"
          label-align="left"
        >
          <t-timeline-item
            v-for="(event, index) in job.events ?? [
              { at: job.updatedAt, state: job.status },
            ]"
            :key="index"
          >
            <div class="flex flex-wrap items-start justify-between gap-x-2">
              <span>{{ label(`status.${event.state}`) }}</span>
              <time class="tabular-nums text-ink-muted">
                {{ date(event.at) }}
              </time>
            </div>
          </t-timeline-item>
        </t-timeline>
      </section>
    </div>
    <template #footer>
      <div
        v-if="job"
        class="job-details-drawer__actions flex flex-wrap justify-end gap-2"
      >
        <t-button
          v-for="action in availableActions"
          :key="action"
          :theme="action === 'remove' ? 'danger' : 'primary'"
          :variant="
            ['retry', 'reprint', 'resume'].includes(action) ? 'base' : 'outline'
          "
          :disabled="
            busy ||
            stale ||
            (isResubmitAction(action) && (!validCopies || !validDestination))
          "
          @click="apply(action, job)"
        >
          {{ label(`actions.${action}`) }}
        </t-button>
      </div>
    </template>
  </t-drawer>
</template>

<style scoped>
.job-drawer {
  container-type: inline-size;
}
.job-drawer > :deep(.t-descriptions),
.job-drawer__section {
  border-top: 1px solid var(--td-component-border);
  padding-top: var(--td-comp-margin-l);
}
.job-drawer__section-title {
  margin: 0 0 var(--td-comp-margin-m);
  color: var(--td-text-color-primary);
  font: var(--td-font-title-medium);
  font-weight: 600;
}
.job-drawer__timeline :deep(.t-timeline-item) {
  --job-timeline-line-height: 24px;
  line-height: var(--job-timeline-line-height);
}
.job-drawer__timeline :deep(.t-timeline-item__content) {
  min-width: 0;
  font: var(--td-font-body-medium);
  line-height: var(--job-timeline-line-height);
}
.job-drawer__timeline :deep(.t-timeline-item__dot) {
  top: calc((var(--job-timeline-line-height) - 8px) / 2);
}
.job-drawer__timeline :deep(.t-timeline-item__tail) {
  top: calc((var(--job-timeline-line-height) + 8px) / 2 + 8px);
  height: auto;
  padding-bottom: 0;
}
.job-drawer__resubmit {
  grid-template-columns: minmax(0, 1fr) minmax(0, 104px);
}
.job-drawer__resubmit :deep(.t-select__wrap),
.job-drawer__resubmit :deep(.t-input-number),
.job-drawer__resubmit :deep(.t-input__wrap),
.job-drawer__resubmit :deep(.t-input) {
  min-width: 0;
  max-width: 100%;
}
@container (max-width: 240px) {
  .job-drawer__resubmit {
    grid-template-columns: minmax(0, 1fr);
  }
}

.job-drawer :deep(.t-descriptions__body) {
  overflow-wrap: anywhere;
}
.job-drawer :deep(.t-descriptions__label) {
  width: 94px;
}
</style>

<style>
.job-details-drawer .t-drawer__header {
  min-height: 0;
  padding: 16px 20px;
}
.job-details-drawer .t-drawer__body {
  padding: 20px;
}
.job-details-drawer .t-drawer__footer {
  padding: 12px 20px;
}
.job-details-drawer .t-drawer__footer .job-details-drawer__actions .t-button {
  margin: 0;
}
.job-details-drawer__title {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
